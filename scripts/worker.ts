// Background worker: Telegram bot (long polling), forwarding of notifications to Telegram, and
// timed reminders (morning schedule, leave-by, start/finish questions, end-of-day summary), and the
// day sheets and trip buttons of staff.
//
//   npm run worker
//
// Runs next to the web app (same .env, same database). If a webhook is set (production behind
// HTTPS, see scripts/telegram-webhook.ts) the worker does not poll and only forwards notifications.
// Stop with Ctrl+C.
import "dotenv/config";
import { botToken, runActions, telegramCall, TelegramError } from "@/server/telegram/api";
import { handleUpdate } from "@/server/telegram/bot";
import { forwardNotifications } from "@/server/telegram/outbox";
import { runReminders } from "@/server/reminders";
import { endLiveLocations } from "@/server/live-location";
import { runHealthAlerts } from "@/server/server-health";
import { runStaffMessages } from "@/server/staff-messages";
import { beat } from "@/server/worker-status";
import { runAtRiskAlerts, runEscalations, runTaskReminders } from "@/server/schedule-alerts";
import { runMissedFunctions } from "@/server/missed-functions";
import { runStationEscalations, runStationQuestions } from "@/server/station-questions";
import { runPushAlerts } from "@/server/push";

let stopping = false;
const startedAt = new Date();
/** What the Telegram part is doing, for the heartbeat ("no bot token", "polling", "webhook", "error"). */
let telegramState = "starting";
/** When the reminder and alert jobs last finished without an error (null: failing or not yet run). */
let remindersOkAt: Date | null = null;
let outboxOk = true;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (...args: unknown[]) => console.log(new Date().toISOString(), ...args);

async function pollLoop() {
  let offset = 0;
  let webhookCheckedAt = 0;
  let webhookUrl = "";
  let announced = "";
  while (!stopping) {
    const token = await botToken().catch(() => null);
    if (!token) {
      telegramState = "no bot token";
      if (announced !== "no-token") log("No Telegram bot token in System configuration. Waiting…");
      announced = "no-token";
      await sleep(30_000);
      continue;
    }
    try {
      if (Date.now() - webhookCheckedAt > 5 * 60_000) {
        webhookUrl = (await telegramCall<{ url: string }>("getWebhookInfo", {}, { token })).url;
        webhookCheckedAt = Date.now();
      }
      if (webhookUrl) {
        telegramState = "webhook (served by the web app)";
        if (announced !== "webhook") log("A webhook is set, so the bot is served by the web app. Polling is off.");
        announced = "webhook";
        await sleep(60_000);
        continue;
      }
      if (announced !== "polling") log("Telegram bot: polling for messages.");
      announced = "polling";
      const updates = await telegramCall<{ update_id: number }[]>("getUpdates", { offset, timeout: 25, allowed_updates: ["message", "edited_message", "callback_query"] }, { token, timeoutMs: 35_000 });
      telegramState = "polling"; // only once Telegram has answered
      for (const u of updates) {
        offset = u.update_id + 1;
        try {
          await runActions(await handleUpdate(u), token);
        } catch (err) {
          log("Could not handle a Telegram update:", err instanceof Error ? err.message : err);
        }
      }
    } catch (err) {
      telegramState = err instanceof TelegramError && err.code === 401 ? "bot token rejected" : "connection error, retrying";
      if (err instanceof TelegramError && err.code === 401) log("Telegram rejected the bot token. Check System configuration.");
      else log("Telegram polling error:", err instanceof Error ? err.message : err);
      await sleep(10_000);
    }
  }
}

async function outboxLoop() {
  while (!stopping) {
    try {
      const token = await botToken();
      if (token) {
        const sent = await forwardNotifications(token);
        if (sent > 0) log(`Forwarded ${sent} notification(s) to Telegram.`);
      }
      outboxOk = true;
    } catch (err) {
      outboxOk = false;
      log("Notification forwarding error:", err instanceof Error ? err.message : err);
    }
    await sleep(10_000);
  }
}

async function reminderLoop() {
  // Each job runs on its own: one failing job does not stop the others.
  const jobs: [string, () => Promise<string | null>][] = [
    [
      "Reminders",
      async () => {
        const token = await botToken().catch(() => null);
        const { sent, failed } = await runReminders(token);
        const counts = sent.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.kind]: (acc[r.kind] ?? 0) + 1 }), {});
        const parts = [sent.length > 0 ? `sent ${Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(", ")}` : null, failed > 0 ? `${failed} could not be sent` : null].filter(Boolean);
        return parts.length > 0 ? parts.join("; ") : null;
      },
    ],
    [
      "Staff on Telegram",
      async () => {
        const r = await runStaffMessages(await botToken().catch(() => null));
        const parts = [r.sheets > 0 ? `day sheet ${r.sheets}` : null, r.trips > 0 ? `trip ${r.trips}` : null, r.questions > 0 ? `“is it over?” ${r.questions}` : null, r.failed > 0 ? `${r.failed} could not be sent` : null].filter(Boolean);
        return parts.length > 0 ? parts.join(", ") : null;
      },
    ],
    ["Station questions", async () => ((n) => (n > 0 ? `${n} sent` : null))(await runStationQuestions(await botToken().catch(() => null)))],
    ["Station alerts (no answer)", async () => ((n) => (n > 0 ? `${n} notification(s)` : null))(await runStationEscalations())],
    ["Live locations ended", async () => ((n) => (n > 0 ? `${n}` : null))(await endLiveLocations())],
    ["Server health", async () => ((n) => (n > 0 ? "told the Global Administrator" : null))(await runHealthAlerts())],
    ["At-risk alerts", async () => ((n) => (n > 0 ? `${n} notification(s)` : null))(await runAtRiskAlerts())],
    ["Unmarked programmes escalated", async () => ((n) => (n > 0 ? `${n} notification(s)` : null))(await runEscalations())],
    ["Missed weddings and functions (tasks)", async () => ((n) => (n > 0 ? `${n} task(s)` : null))(await runMissedFunctions())],
    ["Task reminders", async () => ((n) => (n > 0 ? `${n}` : null))(await runTaskReminders())],
    ["Phone alerts (web push)", async () => ((n) => (n > 0 ? `${n} sent` : null))(await runPushAlerts())],
  ];
  while (!stopping) {
    let ok = true;
    for (const [name, job] of jobs) {
      try {
        const done = await job();
        if (done) log(`${name}: ${done}.`);
      } catch (err) {
        ok = false;
        log(`${name} error:`, err instanceof Error ? err.message : err);
      }
    }
    remindersOkAt = ok ? new Date() : null;
    // Run near the start of each minute.
    await sleep(60_000 - (Date.now() % 60_000) + 500);
  }
}

/** Tells the System page that the worker is alive (every 30 seconds). */
async function heartbeatLoop() {
  while (!stopping) {
    try {
      const reminders = remindersOkAt && Date.now() - remindersOkAt.getTime() < 3 * 60_000 ? "working" : remindersOkAt === null ? "failing or not run yet" : "stuck";
      await beat(startedAt, `Telegram: ${telegramState}; reminders and alerts: ${reminders}; forwarding: ${outboxOk ? "working" : "failing"}`);
    } catch (err) {
      log("Heartbeat error:", err instanceof Error ? err.message : err);
    }
    await sleep(30_000);
  }
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    log("Stopping…");
    stopping = true;
    setTimeout(() => process.exit(0), 1_000).unref();
  });
}

log("Executive Suite worker started.");
void Promise.all([heartbeatLoop(), pollLoop(), outboxLoop(), reminderLoop()]);
