// The background worker: makes and sends the alerts, and reads what people answer in Telegram (long
// polling, so no address on the internet is needed for it).
//
//   npm run worker              runs until Ctrl+C, next to the web app (same .env, same database)
//   npm run worker -- --once    one round and out
//
// Nothing personal is written to the log: only counts and error names.
import "dotenv/config";
import { prisma } from "@/lib/db";
import { runAlertJobs } from "@/server/alert-jobs";
import { showAnswers } from "@/server/alert-send";
import { botToken, telegramCall, TelegramError } from "@/server/telegram/api";
import { handleUpdate } from "@/server/telegram/bot";
import { beat } from "@/server/worker-status";

const once = process.argv.includes("--once");
const startedAt = new Date();
/** "starting", "noToken", "polling", "badToken", "elsewhere" (another program reads this bot) or "retrying". */
let telegram = "starting";
let stopping = false;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (...args: unknown[]) => console.log(new Date().toISOString(), ...args);
const says = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function read(token: string, offset: number, timeout: number): Promise<number> {
  const updates = await telegramCall<{ update_id: number }[]>("getUpdates", { offset, timeout, allowed_updates: ["message", "callback_query"] }, { token, timeoutMs: (timeout + 10) * 1000 });
  telegram = "polling";
  for (const u of updates) {
    offset = u.update_id + 1;
    // One bad update never stops the others; an answer that came twice counts once.
    await handleUpdate(u, token).catch((err) => log("Telegram update failed:", says(err)));
  }
  return offset;
}

async function pollLoop() {
  let offset = 0;
  let before = "";
  while (!stopping) {
    const token = await botToken().catch(() => null);
    if (!token) {
      telegram = "noToken";
      await sleep(15_000);
      continue;
    }
    if (token !== before) offset = 0;
    before = token;
    try {
      offset = await read(token, offset, 25);
    } catch (err) {
      const code = err instanceof TelegramError ? err.code : 0;
      telegram = code === 401 || code === 404 ? "badToken" : code === 409 ? "elsewhere" : "retrying";
      log("Telegram polling:", says(err));
      await sleep(10_000);
    }
  }
}

async function round() {
  const { done, errors } = await runAlertJobs(await botToken().catch(() => null));
  const some = Object.entries(done).filter(([, n]) => n > 0);
  if (some.length) log("Alerts:", some.map(([k, n]) => `${k} ${n}`).join(", "));
  for (const e of errors) log("Alerts error:", e);
}

async function jobLoop() {
  while (!stopping) {
    await round().catch((err) => log("Alerts error:", says(err)));
    await sleep(60_000 - (Date.now() % 60_000) + 500);
  }
}

/** Answers given in the app: the messages in Telegram follow within seconds. */
async function answerLoop() {
  while (!stopping) {
    await sleep(7_000);
    try {
      const token = await botToken();
      if (token) await showAnswers(token);
    } catch (err) {
      log("Answers error:", says(err));
    }
  }
}

async function beatLoop() {
  while (!stopping) {
    await beat(startedAt, telegram).catch((err) => log("Heartbeat error:", says(err)));
    await sleep(30_000);
  }
}

async function main() {
  if (once) {
    const token = await botToken().catch(() => null);
    if (token) {
      // Read, then told as read, so the next run does not get the same ones.
      const offset = await read(token, 0, 0);
      if (offset) await telegramCall("getUpdates", { offset, timeout: 0 }, { token });
    }
    await round();
    await beat(startedAt, token ? "polling" : "noToken");
    await prisma.$disconnect();
    return;
  }
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => {
      stopping = true;
      setTimeout(() => process.exit(0), 1_000).unref();
    });
  log("Worker started.");
  await Promise.all([beatLoop(), pollLoop(), jobLoop(), answerLoop()]);
}

main().catch((err) => {
  log("Worker stopped:", says(err));
  process.exitCode = 1;
});
