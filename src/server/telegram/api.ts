import "server-only";
import { getSecret } from "@/server/system-settings";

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

export async function botToken(): Promise<string | null> {
  return getSecret("telegram.botToken");
}

export async function telegramCall<T = unknown>(method: string, params: Record<string, unknown>, opts: { token?: string; timeoutMs?: number } = {}): Promise<T> {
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

/** The chat cannot receive messages any more (bot blocked, chat deleted, user deactivated). */
export const chatGone = (err: unknown) =>
  err instanceof TelegramError && (err.code === 403 || (err.code === 400 && /chat not found|user is deactivated/i.test(err.description)));

/** What the bot wants to do in reply to one update. */
export type BotAction =
  | { method: "sendMessage"; params: { chat_id: string; text: string; reply_markup?: unknown; link_preview_options?: { is_disabled: boolean } } }
  | { method: "editMessageText"; params: { chat_id: string; message_id: number; text: string; reply_markup?: unknown } }
  | { method: "answerCallbackQuery"; params: { callback_query_id: string; text?: string; show_alert?: boolean } };

export async function runActions(actions: BotAction[], token?: string) {
  for (const a of actions) {
    try {
      await telegramCall(a.method, a.params, { token });
    } catch (err) {
      console.error("Telegram reply failed:", err instanceof Error ? err.message : err);
    }
  }
}
