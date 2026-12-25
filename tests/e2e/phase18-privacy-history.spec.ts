import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage } from "./helpers";
import { says, sent, webhookLeft, work } from "./telegram";

// Personal data, the change history of one programme and work, the backup line, and Telegram that
// says when it is connected (DECISIONS 48-51).

const tag = Date.now().toString(36);
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const TOKEN = `123456789:${"A".repeat(35)}`;
const CHAT = randomInt(1_000_000, 9_000_000) * 1000 + 1;

test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000 });
const cleanUp = async () => {
  webhookLeft(false);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E history %'`);
  await row(`DELETE FROM "telegram_links" WHERE "userId" IN (SELECT "id" FROM "user" WHERE "username" LIKE 'e2e\\_%')`);
  await row(`DELETE FROM "system_settings" WHERE "key" LIKE 'privacy.%'`);
  await row(`DELETE FROM "worker_heartbeats" WHERE "name" IN ('worker', 'backup', 'backup-failed')`);
};
test.beforeAll(cleanUp);
test.afterAll(cleanUp);
const beat = (name: string, detail: string, ago = "0 seconds") =>
  row(`INSERT INTO "worker_heartbeats" ("name", "startedAt", "beatAt", "detail") VALUES ($1, now() AT TIME ZONE 'utc', (now() - $3::interval) AT TIME ZONE 'utc', $2) ON CONFLICT ("name") DO UPDATE SET "beatAt" = EXCLUDED."beatAt", "detail" = EXCLUDED."detail"`, [name, detail, ago]);

test("Telegram: another program's address on the bot is taken off, the page turns to Connected by itself, then the test", async ({ browser }) => {
  test.setTimeout(240_000);
  const ga = await signedInPage(browser, "ga");
  await ga.goto("/settings/system");
  await ga.getByLabel("Bot token").fill(TOKEN);
  await ga.getByRole("button", { name: /Save the bot|Change the bot/ }).click();
  await expect(ga.getByText("Bot saved: @es_test_bot")).toBeVisible();

  webhookLeft(true);
  expect(work([{ do: "poll" }])).toHaveLength(1);
  expect(sent(undefined, "deleteWebhook").at(-1)).toMatchObject({ drop_pending_updates: false });

  // The check says what is wrong, and when it is right.
  await ga.getByRole("button", { name: "Check the bot" }).click();
  await expect(ga.getByText("The bot works, but the program that reads messages is not running.")).toBeVisible();
  await beat("worker", "polling");
  await ga.getByRole("button", { name: "Check the bot" }).click();
  await expect(ga.getByText("The bot works, and messages are being read.")).toBeVisible();

  const one = await signedInPage(browser, "one");
  const clean = noConsoleErrors(one);
  await one.goto("/settings/telegram");
  await one.getByLabel("Your password").fill(login("one").password);
  await one.getByRole("button", { name: "Link Telegram" }).click();
  await expect(one.getByText("Waiting for you to press Start…")).toBeVisible();
  const code = new URL((await one.getByRole("link", { name: "Open Telegram" }).getAttribute("href"))!).searchParams.get("start");
  work([{ do: "updates", list: [says(CHAT, `/start ${code}`)] }]);
  // Nobody touches the page.
  await expect(one.getByText("Connected", { exact: true })).toBeVisible({ timeout: 20_000 });
  await one.getByRole("button", { name: "Send a test message" }).click();
  await expect(one.getByText("Test message sent.")).toBeVisible();
  expect(sent(CHAT).at(-1)?.reply_markup).toBeTruthy();
  clean();
});

test("every change of a programme and of a work can be read by an office login", async ({ browser }) => {
  test.setTimeout(240_000);
  const one = await signedInPage(browser, "one");
  const clean = noConsoleErrors(one);
  await one.goto("/programmes/new?date=2029-03-05");
  await one.getByLabel("Name of the programme").fill(`E2E history ${tag}`);
  await one.getByLabel("Official start").fill("10:00");
  await one.getByLabel("Contact person").fill(`E2E Contact ${tag}`);
  await one.getByLabel("Phone number").fill("9447012345");
  await one.locator(".prog-form > button[type=submit]").click();
  await expect.poll(async () => (await row(`SELECT "id" FROM "programmes" WHERE "title" = $1`, [`E2E history ${tag}`])).length, { timeout: 30_000 }).toBe(1);
  const id = String((await row(`SELECT "id" FROM "programmes" WHERE "title" = $1`, [`E2E history ${tag}`]))[0].id);
  await one.goto(`/programmes/${id}/edit`);
  await one.getByLabel("Official start").fill("11:00");
  await one.getByLabel("Phone number").fill("9447099999");
  await one.locator(".prog-form > button[type=submit]").click();
  await expect.poll(async () => (await row(`SELECT "version" FROM "programmes" WHERE "id" = $1::uuid`, [id]))[0].version, { timeout: 30_000 }).toBe(2);
  await one.goto(`/programmes/${id}`);
  await one.locator("a.prog-history").click();
  await expect(one.getByRole("heading", { level: 1, name: "All changes" })).toBeVisible();
  const list = one.locator(".history-row");
  await expect(list).toHaveCount(2);
  await expect(list.first()).toContainText("Programme changed");
  await expect(list.first()).toContainText("Official start: 10:00 AM → 11:00 AM");
  await expect(list.first()).toContainText("Phone number");
  await expect(list.last()).toContainText("Programme added");
  // Loaded by itself: the browser keeps the programme page (with its call button) behind this one.
  await one.reload();
  await expect(list).toHaveCount(2);
  expect(await one.content()).not.toContain("94470");

  // What the hidden login did reads "The office".
  const ga = login("ga").username;
  await row(`INSERT INTO "audit_logs" ("id", "actorKind", "actorId", "actorName", "channel", "action", "entityType", "entityId", "summary") SELECT gen_random_uuid(), 'user', "id", "name", 'app', 'programme.status', 'programme', $2, 'x' FROM "user" WHERE "username" = $1`, [ga, id]);
  const gaName = String((await row(`SELECT "name" FROM "user" WHERE "username" = $1`, [ga]))[0].name);
  await one.reload();
  await expect(list.first()).toContainText("The office");
  expect(await one.content()).not.toContain(gaName);
  clean();
  await one.goto("/programmes/0190a0a0-0000-7000-8000-000000000001/history");
  await expect(one.getByText("Page not found.")).toBeVisible();

  const works = await row(`SELECT "id" FROM "works" WHERE "removedAt" IS NULL LIMIT 1`);
  if (works.length) {
    await one.goto(`/fund/work/${works[0].id}/history`);
    await expect(one.getByRole("heading", { level: 1, name: "All changes" })).toBeVisible();
  }
});

test("personal data: numbers go after the chosen months, one person is found, the history names nobody", async ({ browser }) => {
  test.setTimeout(240_000);
  const ga = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(ga);
  const id = String((await row(`SELECT "id" FROM "programmes" WHERE "title" = $1`, [`E2E history ${tag}`]))[0].id);
  await ga.goto("/settings?tab=admin");
  await ga.getByRole("link", { name: /Personal data/ }).click();

  // Found by the number, however typed, and by the name.
  for (const q of ["+91 94470 99999", `e2e contact ${tag}`]) {
    await ga.getByLabel("Name or phone number").fill(q);
    await ga.getByRole("button", { name: "Look up" }).click();
    await expect(ga.getByText("1 found. Tap one to correct it.")).toBeVisible();
    await expect(ga.locator(".history-row")).toContainText("9447099999");
  }
  expect(ga.url()).not.toContain("94470");
  const [file] = await Promise.all([ga.waitForEvent("download"), ga.getByRole("button", { name: "Download the list" }).click()]);
  expect(readFileSync(await file.path(), "utf8")).toContain("9447099999");
  await ga.getByLabel("Name or phone number").fill("1");
  await ga.getByRole("button", { name: "Look up" }).click();
  await expect(ga.getByText("Type a name (2 letters or more)")).toBeVisible();
  expect(JSON.stringify(await row(`SELECT * FROM "audit_logs" WHERE "action" = 'privacy.find'`))).not.toMatch(/94470|Contact/);

  // Nothing chosen: nothing goes.
  await row(`UPDATE "programmes" SET "startsAt" = '2020-01-01 04:30', "reachAt" = NULL, "endsAt" = '2020-01-01 05:30' WHERE "id" = $1::uuid`, [id]);
  const phone = async () => (await row(`SELECT "contactPhoneSealed" AS s, "contactName" AS n FROM "programmes" WHERE "id" = $1::uuid`, [id]))[0];
  work([{ do: "jobs" }]);
  expect((await phone()).s).toBeTruthy();
  // It asks first, and says how many.
  await ga.getByLabel("Delete the phone numbers of finished programmes").selectOption("12");
  await ga.getByRole("button", { name: "Save", exact: true }).first().click();
  const ask = ga.getByRole("alertdialog");
  await expect(ask).toContainText("This cannot be undone.");
  await expect(ask).toContainText(/\d+ programmes/);
  expect(await row(`SELECT 1 FROM "system_settings" WHERE "key" = 'privacy.phoneMonths'`)).toHaveLength(0);
  await ask.getByRole("button", { name: "Delete them" }).click();
  await expect.poll(async () => (await row(`SELECT "value" FROM "system_settings" WHERE "key" = 'privacy.phoneMonths'`))[0]?.value).toBe("12");
  await expect(ga.getByText("Saved", { exact: false }).first()).toBeVisible();
  work([{ do: "jobs" }]);
  expect(await phone()).toEqual({ s: null, n: `E2E Contact ${tag}` });

  await ga.getByLabel("Name and phone or email").fill("E2E Office");
  await ga.getByRole("button", { name: "Save", exact: true }).last().click();
  await expect.poll(async () => (await row(`SELECT "value" FROM "system_settings" WHERE "key" = 'privacy.contact'`))[0]?.value).toBe("E2E Office");
  clean();
});

test("the backup line: none, fine, old, and a failed try", async ({ browser }) => {
  test.setTimeout(120_000);
  const ga = await signedInPage(browser, "ga");
  await ga.goto("/settings/system");
  await expect(ga.getByText("No backup yet")).toBeVisible();
  await beat("backup", "2097152");
  await ga.reload();
  await expect(ga.getByText(/^Last backup: /)).toBeVisible();
  await expect(ga.getByText(/2(\.0)? MB, locked/)).toBeVisible();
  await expect(ga.getByText("more than a day old")).toHaveCount(0);
  await beat("backup", "2097152", "30 hours");
  await ga.reload();
  await expect(ga.getByText("more than a day old")).toBeVisible();
  await beat("backup-failed", "1");
  await ga.reload();
  await expect(ga.getByText("The last try did not work")).toBeVisible();
});
