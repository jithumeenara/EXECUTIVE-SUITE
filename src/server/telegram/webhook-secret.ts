import "server-only";
import { createHmac } from "node:crypto";
import { settingsKey } from "@/lib/secret-box";

/** Secret for setWebhook / the X-Telegram-Bot-Api-Secret-Token header, derived from SETTINGS_ENCRYPTION_KEY. */
export function webhookSecret(): string {
  return createHmac("sha256", settingsKey()).update("telegram-webhook-v1").digest("base64url");
}
