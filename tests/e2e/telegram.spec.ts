import { createHmac } from "node:crypto";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, demoLogin, envValue } from "./helpers";

// Telegram bot through the webhook, the way Telegram calls it. The bot's first reply comes back
// in the response body, so no real bot or network is needed. Long polling (npm run worker) runs
// the same handler.

const BASE = process.env.E2E_BASE_URL!;
const BOT = "EsTestOfficeBot";
const FAKE_TOKEN = "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"; // secret-scan: example
const CHAT = 970_000_000 + Math.floor(Math.random() * 1_000_000);
const OTHER_CHAT = CHAT + 1;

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

async function tap(api: APIRequestContext, data: string, chat = CHAT): Promise<Reply & { show_alert?: boolean }> {
  const res = await api.post(`${BASE}/api/telegram/webhook`, {
    headers: { "x-telegram-bot-api-secret-token": webhookSecret() },
    data: { update_id: updateId++, callback_query: { id: `cb${updateId}`, from: { id: chat, is_bot: false }, data, message: { message_id: 42, chat: { id: chat, type: "private" } } } },
  });
  expect(res.status()).toBe(200);
  return res.json();
}

/** "Share my phone number": Telegram sends a contact; user_id is the person whose number it is. */
async function share(api: APIRequestContext, phoneNumber: string, chat: number, owner: number = chat): Promise<Reply & { reply_markup?: { keyboard?: unknown; remove_keyboard?: boolean } }> {
  const res = await api.post(`${BASE}/api/telegram/webhook`, {
    headers: { "x-telegram-bot-api-secret-token": webhookSecret() },
    data: { update_id: updateId++, message: { message_id: updateId, chat: { id: chat, type: "private" }, from: { id: chat, is_bot: false }, contact: { phone_number: phoneNumber, user_id: owner } } },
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
      await page.goto("/settings/telegram");
      await expect(page.getByText("Telegram is not set up yet.")).toBeVisible();

      await botSettings(adminPage, true);
      await page.reload();
      const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Telegram" }) });
      // The password is asked again: a stolen session alone cannot link a chat.
      await card.getByRole("button", { name: "Link Telegram", exact: true }).click();
      await expect(card.getByText("Enter your password.").first()).toBeVisible();
      await card.getByLabel("Your password").fill("not-the-password-123");
      await card.getByRole("button", { name: "Link Telegram", exact: true }).click();
      await expect(card.getByText("Your password is incorrect.").first()).toBeVisible();
      await expect(card.getByRole("link", { name: "Open Telegram" })).toHaveCount(0);
      await card.getByLabel("Your password").fill(demoLogin("pa").password);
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
      // The person also gets a bell notice, so a link they did not make is noticed.
      const notice = await db.query(`SELECT title FROM notifications n JOIN "user" u ON u.id = n."userId" WHERE u.email = $1 AND n.kind = 'security.telegram_linked' ORDER BY n."createdAt" DESC LIMIT 1`, [demoLogin("pa").email]);
      expect(notice.rows[0]?.title).toBe("Telegram linked (@es_test_user)");
      const audits = await db.query(`SELECT summary FROM audit_logs WHERE action = 'telegram.link' ORDER BY "createdAt" DESC LIMIT 1`);
      expect(audits.rows[0].summary).not.toContain(String(CHAT));

      // The app shows the link and can remove it.
      await page.reload();
      await expect(card.getByText("@es_test_user")).toBeVisible();

      // Test the link first: a test message with "I got it"; the tap marks the link as tested.
      const testBox = page.getByRole("region", { name: "Test the link" });
      await expect(testBox.getByText("Not tested", { exact: true })).toBeVisible();
      await expect(testBox.getByText(/^Do this first after linking/)).toBeVisible();
      await testBox.getByRole("button", { name: "Send a test message" }).click();
      // The test bot token is not a real one, so Telegram refuses it; the try is recorded all the same.
      await expect(testBox.getByText(/Telegram rejected the bot token|Telegram could not be reached/)).toBeVisible();
      await page.reload();
      await expect(testBox.getByText(/^Test sent .*tap “I got it”/)).toBeVisible();
      // Another chat cannot answer it.
      expect((await tap(api, "tok", OTHER_CHAT)).text).toContain("This chat is not linked");
      const got = await tap(api, "tok");
      expect(got.method).toBe("editMessageText");
      expect(got.text).toContain("test message received");
      await tap(api, "tok"); // a second tap writes nothing more
      expect((await db.query(`SELECT 1 FROM audit_logs a JOIN "user" u ON u.id::text = a."entityId" WHERE u.email = $1 AND a.action = 'telegram.test_ok' AND a."createdAt" > now() - interval '5 minutes'`, [demoLogin("pa").email])).rowCount).toBe(1);
      await page.reload();
      await expect(testBox.getByText(/^Tested .*: the message arrived\.$/)).toBeVisible();
      await expect(testBox.getByText("Tested", { exact: true })).toBeVisible();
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

  test("start/finish buttons and /next use the app's rules; an admin can unlink", async ({ browser }) => {
    const CHAT2 = CHAT + 2;
    const admin = await browser.newContext({ storageState: authFile("superadmin") });
    const { ctx: anon, api } = await anonymous(browser);
    const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    const adminPage = await admin.newPage();
    const ids: { programmes: string[]; executive?: string } = { programmes: [] };
    try {
      await botSettings(adminPage, true);
      const pa = (await db.query(`SELECT id FROM "user" WHERE email = $1`, [demoLogin("pa").email])).rows[0].id as string;
      const exec = (await db.query(`SELECT "executiveId" FROM executive_assignments WHERE "userId" = $1 LIMIT 1`, [pa])).rows[0].executiveId as string;
      // A programme of the PA's executive today, one two days ahead, and one of an executive the PA is not assigned to.
      // (What happened can be recorded only on the programme's day: src/lib/programme-timing.ts.)
      const day = istToday();
      const mine = (
        await db.query(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, 'E2E Telegram button', $2, $3, 'CONFIRMED', now()) RETURNING id`, [exec, `${day}T10:00:00+05:30`, `${day}T11:00:00+05:30`])
      ).rows[0].id as string;
      ids.programmes.push(mine);
      const ahead = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
      const later = (
        await db.query(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, 'E2E Telegram later', $2, $3, 'CONFIRMED', now()) RETURNING id`, [exec, `${ahead}T10:00:00+05:30`, `${ahead}T11:00:00+05:30`])
      ).rows[0].id as string;
      ids.programmes.push(later);
      ids.executive = (await db.query(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), 'E2E Hidden executive', now()) RETURNING id`)).rows[0].id;
      const hidden = (
        await db.query(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, 'E2E Hidden programme', $2, $3, 'CONFIRMED', now()) RETURNING id`, [ids.executive, `${day}T10:00:00+05:30`, `${day}T11:00:00+05:30`])
      ).rows[0].id as string;
      ids.programmes.push(hidden);
      await db.query(`INSERT INTO telegram_links (id, "userId", "chatId", "telegramUserId") VALUES (gen_random_uuid(), $1, $2, $2)`, [pa, String(CHAT2)]);

      // /next: the next programme of the PA's executive, never the hidden one.
      const next = await say(api, "/next", CHAT2);
      expect(next.text).toContain("Next:");
      expect(next.text).not.toContain("E2E Hidden programme");
      // Contact phones never go to Telegram (the demo programmes have contacts with phones).
      expect(next.text).not.toMatch(/90000\s?000|2000011/);

      // A programme on a later day cannot be marked started or running over yet.
      const tooEarly = await tap(api, `p:start:${later}`, CHAT2);
      expect(tooEarly.show_alert).toBe(true);
      expect(tooEarly.text).toContain("only on that day");
      expect((await tap(api, `p:x15:${later}:${Math.floor(new Date(`${ahead}T11:00:00Z`).getTime() / 60_000).toString(36)}`, CHAT2)).text).toContain("only on that day");
      expect((await db.query(`SELECT status, "expectedEnd" FROM programmes WHERE id = $1`, [later])).rows[0]).toMatchObject({ status: "CONFIRMED", expectedEnd: null });

      // Started → the same status change as the web, recorded as coming from Telegram.
      const started = await tap(api, `p:start:${mine}`, CHAT2);
      expect(started.method).toBe("editMessageText");
      expect(started.text).toContain("“E2E Telegram button” marked started");
      const row = async () => (await db.query(`SELECT status, "expectedEnd", "officialEnd" FROM programmes WHERE id = $1`, [mine])).rows[0];
      expect((await row()).status).toBe("ONGOING");
      const event = await db.query(`SELECT note FROM programme_status_events WHERE "programmeId" = $1 AND "toStatus" = 'ONGOING'`, [mine]);
      expect(event.rows[0].note).toContain("via Telegram");
      const audit = await db.query(`SELECT summary FROM audit_logs WHERE "entityId" = $1 AND action = 'programme.status' ORDER BY "createdAt" DESC LIMIT 1`, [mine]);
      expect(audit.rows[0].summary).toContain("(Telegram)");

      // A second tap (or another PA's tap) changes nothing.
      const again = await tap(api, `p:start:${mine}`, CHAT2);
      expect(again.text).toContain("is already ongoing. Nothing changed.");

      // Running over: the expected end moves, the official end never does.
      // A running-over button without the end it showed is refused (every real one carries it).
      expect((await tap(api, `p:x15:${mine}`, CHAT2)).text).toContain("no longer valid");
      // The test inserts times without a zone, so the stored official end is 11:00 UTC.
      const firstTag = Math.floor(new Date(`${day}T11:00:00Z`).getTime() / 60_000).toString(36);
      const over = await tap(api, `p:x15:${mine}:${firstTag}`, CHAT2);
      expect(over.text).toContain("runs over: +15 min");
      const r1 = await row();
      expect(new Date(r1.expectedEnd).getTime() - new Date(r1.officialEnd).getTime()).toBe(15 * 60_000);
      expect(new Date(r1.officialEnd).toISOString()).toBe(new Date(`${day}T11:00:00+05:30`).toISOString());
      // A button from a question that showed the old end (someone already answered) changes nothing.
      const staleTag = Math.floor(new Date(`${day}T11:00:00+05:30`).getTime() / 60_000).toString(36);
      const stale = await tap(api, `p:x30:${mine}:${staleTag}`, CHAT2);
      expect(stale.text).toContain("was already updated");
      expect(new Date((await row()).expectedEnd).getTime()).toBe(new Date(r1.expectedEnd).getTime());

      // "Other…": the next message gives the minutes; only the first answer to that question counts.
      // The test inserts times without a zone, so the stored end after +15 is 11:15 UTC.
      const currentTag = Math.floor(new Date(`${day}T11:15:00Z`).getTime() / 60_000).toString(36);
      const ask = (await tap(api, `p:xoth:${mine}:${currentTag}`, CHAT2)).text;
      expect(ask).toContain("how many more minutes?");
      expect(ask).toContain("E2E Telegram"); // the prompt names the programme
      // Anything but a number ends the wait: a later number is never taken as minutes.
      expect((await say(api, "twenty", CHAT2)).text).toContain("Not saved");
      await say(api, "20", CHAT2);
      await tap(api, `p:xoth:${mine}:${currentTag}`, CHAT2);
      await say(api, "today", CHAT2);
      await say(api, "15", CHAT2);
      expect(new Date((await row()).expectedEnd).getTime()).toBe(new Date(r1.expectedEnd).getTime());
      await tap(api, `p:xoth:${mine}:${currentTag}`, CHAT2);
      expect((await say(api, "20", CHAT2)).text).toContain("runs over: +20 min");
      expect(new Date((await row()).expectedEnd).getTime()).toBe(new Date(r1.expectedEnd).getTime() + 20 * 60_000);
      await tap(api, `p:xoth:${mine}:${currentTag}`, CHAT2);
      expect((await say(api, "30", CHAT2)).text).toContain("was already updated");
      expect(new Date((await row()).expectedEnd).getTime()).toBe(new Date(r1.expectedEnd).getTime() + 20 * 60_000);

      const done = await tap(api, `p:done:${mine}`, CHAT2);
      expect(done.text).toContain("marked completed");
      expect((await row()).status).toBe("COMPLETED");

      // Attacker-style: another executive's programme, a made-up id, and a forged verb.
      const refused = await tap(api, `p:start:${hidden}`, CHAT2);
      expect(refused.method).toBe("answerCallbackQuery");
      expect(refused.show_alert).toBe(true);
      expect((await db.query(`SELECT status FROM programmes WHERE id = $1`, [hidden])).rows[0].status).toBe("CONFIRMED");
      const missing = await tap(api, "p:start:01a25fa9-0000-7000-8000-000000000000", CHAT2);
      expect(missing.text).toContain("no longer exists");
      expect((await tap(api, `p:cancel:${mine}`, CHAT2)).text).toContain("no longer valid");
      // Someone else pressing a forwarded button from their own chat is not linked.
      expect((await tap(api, `p:start:${mine}`, CHAT2 + 50)).text).toContain("This chat is not linked");

      // The admin sees the link on the user page and can remove it.
      await adminPage.goto(`/settings/users/${pa}`);
      await expect(adminPage.getByText(/Linked on /)).toBeVisible();
      adminPage.once("dialog", (d) => d.accept());
      await adminPage.getByRole("button", { name: "Unlink Telegram" }).click();
      await expect(adminPage.getByText("Not linked")).toBeVisible();
      expect((await say(api, "today", CHAT2)).text).toContain("This chat is not linked");
      const unlinkAudit = await db.query(`SELECT summary FROM audit_logs WHERE action = 'telegram.unlink' AND "entityId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [pa]);
      expect(unlinkAudit.rows[0].summary).toContain("removed by");
    } finally {
      await db.query(`DELETE FROM telegram_links WHERE "chatId" = $1`, [String(CHAT2)]);
      if (ids.programmes.length) {
        await db.query(`DELETE FROM programme_status_events WHERE "programmeId" = ANY($1::uuid[])`, [ids.programmes]);
        await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[])`, [ids.programmes]);
      }
      if (ids.executive) await db.query(`DELETE FROM executives WHERE id = $1`, [ids.executive]);
      await botSettings(adminPage, false).catch(() => undefined);
      await db.end();
      await Promise.all([admin.close(), anon.close()]);
    }
  });

  test("staff without a login link by sharing their own phone number", async ({ browser }) => {
    const admin = await browser.newContext({ storageState: authFile("superadmin") });
    const { ctx: anon, api } = await anonymous(browser);
    const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    const page = await admin.newPage();
    const digits = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
    const number = `98${digits}`;
    const name = `E2E Share Driver ${digits}`;
    const base = CHAT + 10;
    let driverId: string | null = null;
    try {
      await botSettings(page, true);
      // /start in a chat that is not linked offers the one-tap "Share my phone number" button.
      const start = (await say(api, "/start", base)) as Reply & { reply_markup?: { keyboard?: { text: string; request_contact?: boolean }[][] } };
      expect(start.text).toContain("Share my phone number");
      expect(start.reply_markup?.keyboard?.[0]?.[0]?.request_contact).toBe(true);

      // The office adds a relief driver with this number (one form for staff without a login).
      await page.goto("/settings/staff/new");
      await page.locator("label").filter({ hasText: /^Driver$/ }).click();
      await page.getByLabel("Name").fill(name);
      await page.getByLabel("Phone").fill(`+91 ${number.slice(0, 5)} ${number.slice(5)}`);
      await page.getByText("Relief driver", { exact: true }).click();
      await page.getByRole("button", { name: "Add staff" }).click();
      await expect(page).toHaveURL(/\/settings\/staff$/);
      const row = page.getByRole("listitem").filter({ hasText: name });
      await expect(row.getByText("Relief", { exact: true })).toBeVisible();
      await expect(row.getByText("Telegram", { exact: true })).toHaveCount(0);
      driverId = (await db.query(`SELECT id FROM drivers WHERE name = $1`, [name])).rows[0].id;

      // Someone else's contact is refused; an unknown number is refused.
      expect((await share(api, number, base + 1, 555)).text).toContain("only your own number");
      expect((await share(api, "9000000001", base + 2)).text).toContain("not in Executive Suite");
      // Their own number (any format: 0, +91 or plain) links the chat.
      // A Telegram number always comes with its country code (with or without +).
      expect((await share(api, number, base + 5)).text).toContain("not in Executive Suite");
      const linked = await share(api, `91${number}`, base + 3);
      expect(linked.text).toContain(`Linked as ${name}`);
      const audit = await db.query(`SELECT summary FROM audit_logs WHERE action = 'driver.telegram' AND "entityId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [driverId]);
      expect(audit.rows[0].summary).toContain(name);
      // A linked staff chat only receives messages: no schedule for them.
      expect((await say(api, "today", base + 3)).text).toContain("You are linked to Executive Suite");
      await page.reload();
      await expect(page.getByRole("listitem").filter({ hasText: name }).getByText("Telegram", { exact: true })).toBeVisible();

      // A new phone number ends the link (it was proven with the old one).
      await page.getByRole("link", { name, exact: true }).click();
      await expect(page.getByText(/Telegram linked on/)).toBeVisible();
      // The office tests their link: "I got it" under the message shows here.
      const staffTest = page.getByRole("region", { name: "Test the link" });
      await expect(staffTest.getByText("Not tested", { exact: true })).toBeVisible();
      await staffTest.getByRole("button", { name: "Send a test message" }).click();
      await expect(staffTest.getByText(/Telegram rejected the bot token|Telegram could not be reached/)).toBeVisible();
      const got = await tap(api, "tok", base + 3);
      expect(got.text).toContain(`${name}: test message received`);
      await page.reload();
      await expect(staffTest.getByText(/^Tested .*: the message arrived\.$/)).toBeVisible();
      await page.getByLabel("Phone").fill(`+91 9${digits.slice(1)}7`);
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page).toHaveURL(/\/settings\/staff$/);
      expect((await db.query(`SELECT 1 FROM driver_telegram_links WHERE "driverId" = $1`, [driverId])).rowCount).toBe(0);
      expect((await say(api, "today", base + 3)).text).toContain("This chat is not linked");

      // Linked again with the new number, then /unlink from the chat.
      expect((await share(api, `+919${digits.slice(1)}7`, base + 4)).text).toContain(`Linked as ${name}`);
      expect((await say(api, "/unlink", base + 4)).text).toContain("Unlinked");
      expect((await db.query(`SELECT 1 FROM driver_telegram_links WHERE "driverId" = $1`, [driverId])).rowCount).toBe(0);

      // A driver whose login works as a PA: the trips come at once, the schedule only after the password.
      const paId = (await db.query(`SELECT id FROM "user" WHERE email = 'pa@demo.local'`)).rows[0].id as string;
      await db.query(`UPDATE drivers SET "userId" = $2 WHERE id = $1`, [driverId, paId]);
      const both = await share(api, `+919${digits.slice(1)}7`, base + 6);
      expect(both.text).toContain("confirm with your password");
      expect((await db.query(`SELECT 1 FROM driver_telegram_links WHERE "driverId" = $1`, [driverId])).rowCount).toBe(1);
      expect((await db.query(`SELECT "chatId" FROM telegram_link_requests WHERE "userId" = $1`, [paId])).rows).toEqual([{ chatId: String(base + 6) }]);
      expect((await say(api, "today", base + 6)).text).toContain("You are linked to Executive Suite");
      // "Not me" ends that chat altogether.
      const links = async () => (await db.query(`SELECT "chatId" FROM driver_telegram_links WHERE "driverId" = $1`, [driverId])).rows;
      const pa = await browser.newContext({ storageState: authFile("pa") });
      const theirs = await pa.newPage();
      await theirs.goto("/settings/telegram");
      await theirs.getByRole("button", { name: "Not me" }).click();
      await expect(theirs.getByRole("heading", { name: "Confirm Telegram link" })).toHaveCount(0);
      await pa.close();
      expect(await links()).toEqual([]);
      // Their own confirmed chat stays the only one until another is confirmed with the password.
      await db.query(`INSERT INTO telegram_links (id, "userId", "chatId", "telegramUserId") VALUES (gen_random_uuid(), $1, $2, $2)`, [paId, String(base + 7)]);
      expect((await share(api, `+919${digits.slice(1)}7`, base + 8)).text).toContain("confirm with your password");
      expect(await links()).toEqual([]);
      await db.query(`DELETE FROM telegram_links WHERE "userId" = $1`, [paId]);
      // A blocked login links nothing.
      await db.query(`UPDATE "user" SET banned = true WHERE id = $1`, [paId]);
      const blocked = await share(api, `+919${digits.slice(1)}7`, base + 9).finally(() => db.query(`UPDATE "user" SET banned = false WHERE id = $1`, [paId]));
      expect(blocked.text).toContain("cannot use Telegram now");
      expect(await links()).toEqual([]);
    } finally {
      for (const table of ["telegram_links", "telegram_link_requests"]) await db.query(`DELETE FROM ${table} WHERE "userId" IN (SELECT id FROM "user" WHERE email = 'pa@demo.local')`);
      if (driverId) await db.query(`DELETE FROM drivers WHERE id = $1`, [driverId]);
      await botSettings(page, false).catch(() => undefined);
      await db.end();
      await Promise.all([admin.close(), anon.close()]);
    }
  });

  test("an account shared by phone is linked only after the password is given in the app", async ({ browser }) => {
    const admin = await browser.newContext({ storageState: authFile("superadmin") });
    const pa = await browser.newContext({ storageState: authFile("pa") });
    const { ctx: anon, api } = await anonymous(browser);
    const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    const adminPage = await admin.newPage();
    const page = await pa.newPage();
    const digits = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
    const chat = CHAT + 40;
    const paId = (await db.query(`SELECT id FROM "user" WHERE email = 'pa@demo.local'`)).rows[0].id as string;
    try {
      await botSettings(adminPage, true);
      await page.goto("/settings/profile");
      await page.getByLabel("Phone").fill(`+91 97${digits}`);
      await page.getByRole("button", { name: "Save profile" }).click();
      await expect(page.getByText("Profile saved.")).toBeVisible();

      // Sharing the number only makes a request: the chat is not linked yet.
      const r = await share(api, `9197${digits}`, chat);
      expect(r.text).toContain("confirm with your password");
      expect(r.text).not.toContain("Anu");
      expect((await say(api, "today", chat)).text).toContain("This chat is not linked");
      expect((await db.query(`SELECT 1 FROM telegram_links WHERE "userId" = $1`, [paId])).rowCount).toBe(0);

      // The person confirms in the app with the password.
      await page.goto("/settings/telegram");
      const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Confirm Telegram link" }) });
      await card.getByLabel("Your password").fill("not-the-password-123");
      await card.getByRole("button", { name: "Confirm and link" }).click();
      await expect(card.getByText("Your password is incorrect.").first()).toBeVisible();
      await card.getByLabel("Your password").fill(demoLogin("pa").password);
      await card.getByRole("button", { name: "Confirm and link" }).click();
      // The page shows the link (the request card is gone).
      await expect(page.getByRole("button", { name: "Unlink Telegram" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Confirm Telegram link" })).toHaveCount(0);
      expect((await say(api, "today", chat)).text).not.toContain("This chat is not linked");
      const audit = await db.query(`SELECT summary FROM audit_logs WHERE action = 'telegram.link' AND "entityId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [paId]);
      expect(audit.rows[0].summary).toContain("confirmed with password");

      // A second share is refused by "Not me" (no link is made).
      expect((await share(api, `+9197${digits}`, chat + 1)).text).toContain("confirm with your password");
      await page.reload();
      await page.getByRole("button", { name: "Not me" }).click();
      await expect(page.getByRole("heading", { name: "Confirm Telegram link" })).toHaveCount(0);
      expect((await db.query(`SELECT 1 FROM telegram_link_requests WHERE "userId" = $1`, [paId])).rowCount).toBe(0);
    } finally {
      await db.query(`DELETE FROM telegram_links WHERE "userId" = $1`, [paId]);
      await db.query(`DELETE FROM telegram_link_requests WHERE "userId" = $1`, [paId]);
      await db.query(`UPDATE staff_profiles SET "phoneSealed" = NULL WHERE "userId" = $1`, [paId]);
      await botSettings(adminPage, false).catch(() => undefined);
      await db.end();
      await Promise.all([admin.close(), pa.close(), anon.close()]);
    }
  });
});
