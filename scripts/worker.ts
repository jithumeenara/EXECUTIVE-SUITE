// Background worker: Telegram bot (long polling), forwarding of notifications to Telegram, and
// timed reminders (morning schedule, leave-by, start/finish questions, end-of-day summary).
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

let stopping = false;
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
        if (announced !== "webhook") log("A webhook is set, so the bot is served by the web app. Polling is off.");
        announced = "webhook";
        await sleep(60_000);
        continue;
      }
      if (announced !== "polling") log("Telegram bot: polling for messages.");
      announced = "polling";
      const updates = await telegramCall<{ update_id: number }[]>("getUpdates", { offset, timeout: 25, allowed_updates: ["message", "callback_query"] }, { token, timeoutMs: 35_000 });
      for (const u of updates) {
        offset = u.update_id + 1;
        try {
          await runActions(await handleUpdate(u), token);
        } catch (err) {
          log("Could not handle a Telegram update:", err instanceof Error ? err.message : err);
        }
      }
    } catch (err) {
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
    } catch (err) {
      log("Notification forwarding error:", err instanceof Error ? err.message : err);
    }
    await sleep(10_000);
  }
}

async function reminderLoop() {
  while (!stopping) {
    try {
      const token = await botToken().catch(() => null);
      const { sent, failed } = await runReminders(token);
      if (sent.length > 0) {
        const counts = sent.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.kind]: (acc[r.kind] ?? 0) + 1 }), {});
        log(`Reminders sent: ${Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(", ")}.`);
      }
      if (failed > 0) log(`${failed} reminder(s) could not be sent.`);
    } catch (err) {
      log("Reminder error:", err instanceof Error ? err.message : err);
    }
    // Run near the start of each minute.
    await sleep(60_000 - (Date.now() % 60_000) + 500);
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
void Promise.all([pollLoop(), outboxLoop(), reminderLoop()]);
