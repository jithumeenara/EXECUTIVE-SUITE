import "server-only";
import { prisma } from "@/lib/db";
import { appAudit } from "@/server/audit";
import { getSecret } from "@/server/system-settings";
import { plainOf } from "@/lib/tg-html";

// Minimal Telegram Bot API client (https://core.telegram.org/bots/api). The token comes from
// System configuration (stored sealed) and is never logged: errors carry only the method name.

export class TelegramError extends Error {
  constructor(
    public method: string,
    public code: number,
    public description: string,
  ) {
    super(`Telegram ${method} failed (${code}): ${description}`);
    this.name = "TelegramError";
  }
}

const API = "https://api.telegram.org";

/**
 * New messages of the bot. An address left behind by another program (an earlier app on the same
 * bot) keeps them from us: it is taken off once, with the messages still waiting kept.
 */
export async function getUpdates<T>(token: string, offset: number, timeout: number): Promise<T[]> {
  const ask = () => telegramCall<T[]>("getUpdates", { offset, timeout, allowed_updates: ["message", "edited_message", "callback_query"] }, { token, timeoutMs: (timeout + 10) * 1000 });
  try {
    return await ask();
  } catch (err) {
    if (!(err instanceof TelegramError && err.code === 409 && /webhook/i.test(err.description))) throw err;
    await telegramCall("deleteWebhook", { drop_pending_updates: false }, { token });
    // Shown in "All changes": somebody else may be using the token.
    await prisma.$transaction((tx) => appAudit(tx, { action: "system.bot.webhook", entityType: "setting", entityId: "telegram.botToken", summary: "Another program was reading the Telegram bot: its address was taken off. If this comes again, change the bot token." }));
    return ask();
  }
}

export async function botToken(): Promise<string | null> {
  return getSecret("telegram.botToken");
}

/** Messages are HTML (src/lib/tg-html.ts: everything people typed is escaped). */
const MESSAGE = new Set(["sendMessage", "editMessageText"]);

export async function telegramCall<T = unknown>(method: string, params: Record<string, unknown>, opts: { token?: string; timeoutMs?: number } = {}): Promise<T> {
  if (!MESSAGE.has(method) || typeof params.text !== "string") return call<T>(method, params, opts);
  try {
    return await call<T>(method, { ...params, parse_mode: "HTML" }, opts);
  } catch (err) {
    // A message Telegram cannot read as HTML still goes out, as the same words in plain text.
    if (!(err instanceof TelegramError && err.code === 400 && /can't parse entities/i.test(err.description))) throw err;
    console.error(`Telegram ${method}: HTML refused, sent as plain text.`);
    const plain: Record<string, unknown> = { ...params, text: plainOf(params.text) };
    delete plain.parse_mode;
    return call<T>(method, plain, opts);
  }
}

async function call<T>(method: string, params: Record<string, unknown>, opts: { token?: string; timeoutMs?: number }): Promise<T> {
  const token = opts.token ?? (await botToken());
  if (!token) throw new TelegramError(method, 0, "no bot token configured");
  let res: Response;
  try {
    res = await fetch(`${API}/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
      cache: "no-store",
    });
  } catch (err) {
    throw new TelegramError(method, 0, err instanceof Error ? err.name : "network error");
  }
  const body = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string; error_code?: number } | null;
  if (!body?.ok) throw new TelegramError(method, body?.error_code ?? res.status, (body?.description ?? "unknown error").slice(0, 200));
  return body.result as T;
}

/** Certainly not delivered, and not because of this message: no connection, or too many calls. */
export const telegramDown = (err: unknown) => err instanceof TelegramError && (err.code === 429 || (err.code === 0 && err.description !== "TimeoutError"));
/** No answer in time: it may have been delivered, so it counts as a try. */
export const telegramSlow = (err: unknown) => err instanceof TelegramError && err.code === 0 && err.description === "TimeoutError";

/** The chat cannot receive messages any more (bot blocked, chat deleted, user deactivated). */
export const chatGone = (err: unknown) =>
  err instanceof TelegramError && (err.code === 403 || (err.code === 400 && /chat not found|user is deactivated/i.test(err.description)));

