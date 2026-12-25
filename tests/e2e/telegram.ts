import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { e2eEnv } from "../../scripts/e2e-env.mjs";

// The worker and "people on Telegram" for the tests. Nothing leaves this computer.

const DIR = join(process.cwd(), ".dev", "telegram-e2e");
type Row = Record<string, unknown>;

/** Runs the steps in the worker's own process, as the worker would. */
export function work(steps: unknown[]): Row[] {
  const r = spawnSync("npx tsx --conditions=react-server tests/e2e/alert-run.ts", { shell: true, encoding: "utf8", timeout: 90_000, env: { ...process.env, ...e2eEnv(), E2E_STEPS: JSON.stringify(steps) } });
  const line = r.stdout.split("\n").find((l) => l.startsWith("RESULT "));
  if (r.status !== 0 || !line) throw new Error(`worker: ${r.stderr}\n${r.stdout}`);
  const out = JSON.parse(line.slice(7)) as Row[];
  const errors = out.flatMap((x) => (x?.errors as string[] | undefined) ?? []);
  if (errors.length) throw new Error(errors.join("\n"));
  return out;
}

const file = (name: string) => join(DIR, name);
const read = (name: string): Row[] => (existsSync(file(name)) ? readFileSync(file(name), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Row) : []);
export const clearSent = () => ["sent.jsonl", "push.jsonl"].forEach((f) => writeFileSync(file(f), ""));
/** While on, no call to Telegram gets through, as when the internet or Telegram is down. */
export const telegramDown = (on: boolean) => (on ? writeFileSync(file("down"), "") : rmSync(file("down"), { force: true }));
/** An address of another program is still on the bot: Telegram gives this app no messages. */
export const webhookLeft = (on: boolean) => (on ? writeFileSync(file("webhook"), "") : rmSync(file("webhook"), { force: true }));
export const pushed = () => read("push.jsonl");
/** Every call to a chat, oldest first. */
export const sent = (chat?: number, method = "sendMessage") => read("sent.jsonl").filter((m) => m.method === method && (chat === undefined || String(m.chat_id) === String(chat)));

export interface Btn {
  text: string;
  callback_data?: string;
  url?: string;
}
export const buttons = (m: Row): Btn[] => ((m.reply_markup as { inline_keyboard?: Btn[][] } | undefined)?.inline_keyboard ?? []).flat();

let n = Date.now() % 1_000_000_000;
export const says = (chat: number, text: string, from = chat) => ({ update_id: n++, message: { message_id: n, from: { id: from, language_code: "en" }, chat: { id: chat, type: "private" }, text } });
export const shares = (chat: number, phone: string, owner = chat) => ({ update_id: n++, message: { message_id: n, from: { id: chat, language_code: "en" }, chat: { id: chat, type: "private" }, contact: { phone_number: phone, user_id: owner } } });
export const taps = (chat: number, data: string, m: Row, from = chat) => ({ update_id: n++, callback_query: { id: String(n), from: { id: from, language_code: "en" }, data, message: { message_id: m.result_id, chat: { id: chat, type: "private" } } } });
