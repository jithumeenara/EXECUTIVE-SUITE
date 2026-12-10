import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import pg from "pg";
import { authFile } from "./helpers";

// Telegram bot through the webhook, the way Telegram calls it. The bot's first reply comes back
// in the response body, so no real bot or network is needed. Long polling (npm run worker) runs
// the same handler.

const BASE = "http://localhost:3000";
const BOT = "EsTestOfficeBot";
const FAKE_TOKEN = "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const CHAT = 970_000_000 + Math.floor(Math.random() * 1_000_000);
const OTHER_CHAT = CHAT + 1;

function envValue(name: string): string {
  if (process.env[name]) return process.env[name]!;
  const line = readFileSync(join(process.cwd(), ".env"), "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${name}=`));
  if (!line) throw new Error(`${name} is not set`);
  return line.slice(name.length + 1).replace(/^["']|["']$/g, "");
}

/** Same derivation as src/server/telegram/webhook-secret.ts. */
const webhookSecret = () => createHmac("sha256", Buffer.from(envValue("SETTINGS_ENCRYPTION_KEY"), "base64url")).update("telegram-webhook-v1").digest("base64url");

const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

type Reply = { method?: string; chat_id?: string; text?: string; reply_markup?: { inline_keyboard: { text: string; callback_data: string }[][] } };

let updateId = 1;
async function say(api: APIRequestContext, text: string, chat = CHAT, from = chat): Promise<Reply> {
  const res = await api.post(`${BASE}/api/telegram/webhook`, {
    headers: { "x-telegram-bot-api-secret-token": webhookSecret() },
    data: { update_id: updateId++, message: { message_id: updateId, chat: { id: chat, type: "private" }, from: { id: from, is_bot: false, username: "es_test_user" }, text } },
  });
  expect(res.status()).toBe(200);
  return res.json();
}

async function tap(api: APIRequestContext, data: string): Promise<Reply> {
  const res = await api.post(`${BASE}/api/telegram/webhook`, {
    headers: { "x-telegram-bot-api-secret-token": webhookSecret() },
    data: { update_id: updateId++, callback_query: { id: `cb${updateId}`, from: { id: CHAT, is_bot: false }, data, message: { message_id: 42, chat: { id: CHAT, type: "private" } } } },
  });
  expect(res.status()).toBe(200);
  return res.json();
}

const buttons = (r: Reply) => (r.reply_markup?.inline_keyboard ?? []).flat().map((b) => b.callback_data);

async function botSettings(page: Page, on: boolean) {
  await page.goto("/settings/system");
  const telegram = page.locator("section").filter({ has: page.getByRole("heading", { name: "Telegram bot" }) });
  await telegram.getByLabel("Bot username").fill(on ? BOT : "");
  if (on) await telegram.getByLabel("Bot token", { exact: true }).fill(FAKE_TOKEN);
  else if ((await telegram.getByLabel("Remove the saved bot token").count()) > 0) await telegram.getByLabel("Remove the saved bot token").check();
  await telegram.getByRole("button", { name: "Save", exact: true }).click();
  await expect(telegram.getByText(/^(Saved\.|Nothing changed\.)$/)).toBeVisible();
}

async function anonymous(browser: Browser) {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  return { ctx, api: ctx.request };
}

test.describe("Telegram bot", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("link with a one-time code, ask for a day by month and date, then unlink", async ({ browser }) => {
    const admin = await browser.newContext({ storageState: authFile("superadmin") });
    const pa = await browser.newContext({ storageState: authFile("pa") });
    const { ctx: anon, api } = await anonymous(browser);
    const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    const adminPage = await admin.newPage();
    const page = await pa.newPage();
    try {
      // Before the bot is set up, the card says so.
      await botSettings(adminPage, false);
      await page.goto("/settings");
      await expect(page.getByText("Telegram is not set up yet.")).toBeVisible();

      await botSettings(adminPage, true);
      await page.reload();
      const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Telegram" }) });
      await card.getByRole("button", { name: "Link Telegram", exact: true }).click();
      const open = card.getByRole("link", { name: "Open Telegram" });
      await expect(open).toBeVisible();
      const href = (await open.getAttribute("href"))!;
      expect(href).toMatch(new RegExp(`^https://t\\.me/${BOT}\\?start=[A-Za-z0-9_-]{24}$`));
      const code = new URL(href).searchParams.get("start")!;
      // Only the hash of the code is stored.
      const stored = await db.query(`SELECT "codeHash" FROM telegram_link_codes WHERE "codeHash" = $1`, [code]);
      expect(stored.rowCount).toBe(0);

      // The webhook refuses calls without Telegram's secret header.
      const noSecret = await api.post(`${BASE}/api/telegram/webhook`, { data: { update_id: 1 } });
      expect(noSecret.status()).toBe(401);
      const wrong = await api.post(`${BASE}/api/telegram/webhook`, { headers: { "x-telegram-bot-api-secret-token": "x".repeat(43) }, data: { update_id: 1 } });
      expect(wrong.status()).toBe(401);

      // An unlinked chat gets nothing but the linking instructions.
      expect((await say(api, "today")).text).toContain("This chat is not linked");
      expect((await say(api, "/start")).text).toContain("This chat is not linked");
      expect((await say(api, "/start AAAAAAAAAAAAAAAAAAAAAAAA")).text).toContain("expired or was already used");

      // Linking.
      const linked = await say(api, `/start ${code}`);
      expect(linked.method).toBe("sendMessage");
      expect(linked.chat_id).toBe(String(CHAT));
      expect(linked.text).toContain("Linked to Executive Suite as");
      // The code works once, also from another chat.
      expect((await say(api, `/start ${code}`, OTHER_CHAT)).text).toContain("expired or was already used");
      // Someone else writing in a group or with another account is not the linked person.
      expect((await say(api, "today", CHAT, CHAT + 99)).text).toContain("This chat is not linked");

      // schedule → months → a month → a date.
      const today = istToday();
      const months = await say(api, "schedule");
      expect(months.text).toBe("Which month?");
      expect(buttons(months)[0]).toBe(`m:${today.slice(0, 7)}`);
      expect(buttons(months)).toHaveLength(12);

      const days = await tap(api, `m:${today.slice(0, 7)}`);
      expect(days.method).toBe("editMessageText");
      expect(days.text).toContain("Which date in");
      expect(buttons(days)).toContain(`d:${today}`);
      expect(buttons(days)).toContain("months");

      const day = await tap(api, `d:${today}`);
      expect(day.method).toBe("editMessageText");
      expect(day.text).toContain("Coastal safety review");
      expect(day.text).toContain("Fisheries harbour visit");
      // Neendakara → Vadakara cannot be done in an hour: the bot says so instead of an impossible "Leave by".
      expect(day.text).toContain("Clash: not enough time to reach the next programme");
      expect(buttons(day)).toEqual([`m:${today.slice(0, 7)}`, "months"]);

      // After picking a month, a typed day number is read in that month.
      await tap(api, `m:${today.slice(0, 7)}`);
      const typed = await say(api, String(Number(today.slice(8))));
      expect(typed.text).toContain("Coastal safety review");

      expect((await say(api, "/today")).text).toContain("Public meeting");
      expect((await say(api, "tomorrow")).text).toBeTruthy();
      expect((await say(api, "what?")).text).toContain("Sorry, I did not understand that.");
      expect((await tap(api, "x:nonsense")).method).toBe("answerCallbackQuery");

      // The link and the audit entry exist; the chat id is not in the audit summary.
      const link = await db.query(`SELECT "chatId", username FROM telegram_links WHERE "chatId" = $1`, [String(CHAT)]);
      expect(link.rowCount).toBe(1);
      expect(link.rows[0].username).toBe("es_test_user");
      const audits = await db.query(`SELECT summary FROM audit_logs WHERE action = 'telegram.link' ORDER BY "createdAt" DESC LIMIT 1`);
      expect(audits.rows[0].summary).not.toContain(String(CHAT));

      // The app shows the link and can remove it.
      await page.reload();
      await expect(card.getByText("@es_test_user")).toBeVisible();
      page.once("dialog", (d) => d.accept());
      await card.getByRole("button", { name: "Unlink Telegram" }).click();
      await expect(card.getByRole("button", { name: "Link Telegram", exact: true })).toBeVisible();
      expect((await say(api, "today")).text).toContain("This chat is not linked");
      expect((await db.query(`SELECT 1 FROM telegram_links WHERE "chatId" = $1`, [String(CHAT)])).rowCount).toBe(0);
    } finally {
      await db.query(`DELETE FROM telegram_links WHERE "chatId" IN ($1, $2)`, [String(CHAT), String(OTHER_CHAT)]);
      await botSettings(adminPage, false).catch(() => undefined);
      await db.end();
      await Promise.all([admin.close(), pa.close(), anon.close()]);
    }
  });
});
