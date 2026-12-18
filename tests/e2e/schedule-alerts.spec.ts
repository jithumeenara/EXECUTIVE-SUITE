import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, demoLogin, envValue } from "./helpers";

const BASE = process.env.E2E_BASE_URL!;
const BOT = "EsTestOfficeBot";
const FAKE_TOKEN = "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"; // secret-scan: example

/** "YYYY-MM-DD" in India time, `days` from today. */
function istDay(days: number) {
  return new Date(Date.now() + 330 * 60_000 + days * 86_400_000).toISOString().slice(0, 10);
}

async function createProgramme(page: Page, title: string, day: string, start: string, end: string) {
  await page.goto("/programmes/new");
  await page.getByLabel("Programme title").fill(title);
  await page.getByLabel("Official start").fill(`${day}T${start}`);
  await page.getByLabel("Official end").fill(`${day}T${end}`);
  await page.getByLabel("Status").selectOption("PLANNED");
  await page.getByRole("button", { name: "Create programme" }).click();
  await expect(page).toHaveURL(/\/programmes\/[0-9a-f-]{36}$/);
  return new URL(page.url()).pathname;
}

test.describe("schedule-change alerts", () => {
  test("the executive hears about new and cancelled programmes in the next 48 hours, not later ones", async ({ browser }) => {
    test.setTimeout(120_000);
    const paCtx = await browser.newContext({ baseURL: BASE, storageState: authFile("pa") });
    const exCtx = await browser.newContext({ baseURL: BASE, storageState: authFile("executive") });
    const pa = await paCtx.newPage();
    const ex = await exCtx.newPage();
    const stamp = Date.now();
    const soon = `E2E Alert soon ${stamp}`;
    const later = `E2E Alert later ${stamp}`;
    const made: string[] = [];
    // Programmes left behind by an interrupted earlier run would clash with these.
    const pre = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await pre.connect();
    await pre.query(`DELETE FROM programmes WHERE title LIKE 'E2E Alert %'`);
    await pre.end();
    try {
      made.push(await createProgramme(pa, soon, istDay(1), "19:00", "19:30"));
      made.push(await createProgramme(pa, later, istDay(10), "19:00", "19:30"));

      await ex.goto("/notifications");
      await expect(ex.getByText(`Schedule change: ${soon}`).first()).toBeVisible();
      await expect(ex.getByText(/^New programme: /).first()).toBeVisible();
      await expect(ex.getByText(`Schedule change: ${later}`)).toHaveCount(0);

      // Cancelled with a reason: the executive is told, with the reason.
      await pa.goto(made[0]);
      await pa.getByRole("button", { name: /change status/i }).click();
      await pa.getByText("Cancel programme", { exact: true }).first().click();
      await pa.getByLabel("Reason for cancelling").fill("Host is unwell");
      await pa.getByRole("button", { name: "Cancel programme" }).click();
      await expect(pa.locator("section").filter({ has: pa.getByRole("heading", { name: "Status" }) }).getByText("Cancelled", { exact: true })).toBeVisible();
      await ex.goto("/notifications");
      await expect(ex.getByText(/Cancelled: .*\. Reason: Host is unwell/).first()).toBeVisible();

      // The PA who made the change is not told about their own change.
      await pa.goto("/notifications");
      await expect(pa.getByText(`Schedule change: ${soon}`)).toHaveCount(0);
    } finally {
      // Also anything a slow run created without reaching the programme page.
      const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
      await db.connect();
      for (const row of (await db.query(`SELECT id FROM programmes WHERE title IN ($1, $2)`, [soon, later])).rows) if (!made.includes(`/programmes/${row.id}`)) made.push(`/programmes/${row.id}`);
      await db.end();
      for (const url of made) {
        await pa.goto(url);
        if ((await pa.getByRole("button", { name: "Delete programme" }).count()) === 0) continue;
        pa.once("dialog", (d) => d.accept());
        await pa.getByRole("button", { name: "Delete programme" }).click();
        await expect(pa).toHaveURL(/\/programmes$/);
      }
      await paCtx.close();
      await exCtx.close();
    }
  });
});

test.describe("worker status and Telegram test message", () => {
  test("the System page shows whether the worker is running", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, storageState: authFile("superadmin") });
    const page = await ctx.newPage();
    const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    const saved = (await db.query(`SELECT * FROM worker_heartbeats WHERE name = 'worker'`)).rows[0];
    try {
      await db.query(`INSERT INTO worker_heartbeats (name, "startedAt", "beatAt", detail) VALUES ('worker', now() - interval '1 hour', now(), 'Telegram: polling') ON CONFLICT (name) DO UPDATE SET "beatAt" = now(), "startedAt" = now() - interval '1 hour', detail = 'Telegram: polling'`);
      await page.goto("/settings/system");
      const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Background worker" }) });
      await expect(card.getByText("Running", { exact: true })).toBeVisible();
      await expect(card).toContainText("Telegram: polling");

      await db.query(`UPDATE worker_heartbeats SET "beatAt" = now() - interval '10 minutes' WHERE name = 'worker'`);
      await page.reload();
      await expect(card.getByText("Stopped", { exact: true })).toBeVisible();
      await expect(card.getByText("The worker is not running")).toBeVisible();
    } finally {
      if (saved) await db.query(`UPDATE worker_heartbeats SET "startedAt" = $2, "beatAt" = $3, detail = $4 WHERE name = $1`, [saved.name, saved.startedAt, saved.beatAt, saved.detail]);
      else await db.query(`DELETE FROM worker_heartbeats WHERE name = 'worker'`);
      await db.end();
      await ctx.close();
    }
  });

  test("a linked person can send themselves a test message, at most once a minute", async ({ browser }) => {
    const admin = await browser.newContext({ baseURL: BASE, storageState: authFile("superadmin") });
    const paCtx = await browser.newContext({ baseURL: BASE, storageState: authFile("pa") });
    const adminPage = await admin.newPage();
    const page = await paCtx.newPage();
    const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    const pa = (await db.query(`SELECT id FROM "user" WHERE email = $1`, [demoLogin("pa").email])).rows[0].id as string;
    const setBot = async (on: boolean) => {
      await adminPage.goto("/settings/system");
      const telegram = adminPage.locator("section").filter({ has: adminPage.getByRole("heading", { name: "Telegram bot" }) });
      await telegram.getByLabel("Bot username").fill(on ? BOT : "");
      if (on) await telegram.getByLabel("Bot token", { exact: true }).fill(FAKE_TOKEN);
      else if ((await telegram.getByLabel("Remove the saved bot token").count()) > 0) await telegram.getByLabel("Remove the saved bot token").check();
      await telegram.getByRole("button", { name: "Save", exact: true }).click();
      await expect(telegram.getByText(/^(Saved\.|Nothing changed\.)$/)).toBeVisible();
    };
    try {
      await setBot(true);
      const chat = String(980_000_000 + Math.floor(Math.random() * 1_000_000));
      await db.query(`DELETE FROM telegram_links WHERE "userId" = $1`, [pa]);
      await db.query(`INSERT INTO telegram_links (id, "userId", "chatId", "telegramUserId") VALUES (gen_random_uuid(), $1, $2, $2)`, [pa, chat]);
      // A test message was just sent: the next one is refused before anything goes to Telegram.
      await db.query(`INSERT INTO audit_logs (id, "actorId", action, "entityType", "entityId", summary) VALUES (uuidv7(), $1, 'telegram.test', 'user', $1, 'Sent a Telegram test message')`, [pa]);
      await page.goto("/settings/telegram");
      await page.getByRole("button", { name: "Send a test message" }).click();
      await expect(page.getByText(/less than a minute ago/)).toBeVisible();
    } finally {
      await db.query(`DELETE FROM telegram_links WHERE "userId" = $1`, [pa]);
      await setBot(false);
      await db.end();
      await admin.close();
      await paCtx.close();
    }
  });
});
