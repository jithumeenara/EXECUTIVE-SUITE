// Sets or removes the Telegram webhook (production, HTTPS only).
//
//   npm run telegram:webhook -- set https://suite.example.org
//   npm run telegram:webhook -- delete
//
// With a webhook, Telegram calls https://<host>/api/telegram/webhook with a secret header and the
// worker stops polling (it keeps forwarding notifications). Without one, the worker polls.
import "dotenv/config";
import { telegramCall } from "@/server/telegram/api";
import { webhookSecret } from "@/server/telegram/webhook-secret";

async function main() {
  const [action, base] = process.argv.slice(2);
  if (action === "set") {
    const site = (base ?? "").replace(/\/+$/, "");
    if (!/^https:\/\/[^/]+$/.test(site)) throw new Error("Give the site address, for example: npm run telegram:webhook -- set https://suite.example.org");
    const url = `${site}/api/telegram/webhook`;
    await telegramCall("setWebhook", { url, secret_token: webhookSecret(), allowed_updates: ["message", "edited_message", "callback_query"], drop_pending_updates: true });
    console.log(`Webhook set to ${url}.`);
  } else if (action === "delete") {
    await telegramCall("deleteWebhook", { drop_pending_updates: false });
    console.log("Webhook removed. Run npm run worker to poll instead.");
  } else {
    throw new Error("Use: set <https://host> | delete");
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
