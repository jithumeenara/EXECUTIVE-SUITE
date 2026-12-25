import { expect, test, type Page } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// The office's own types of programme, and times with AM and PM (DECISIONS 53, 54).

const tag = Date.now().toString(36);
const name = (s: string) => `E2E T19 ${s} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const YEAR = 2060 + Math.floor(Math.random() * 900);
test.use({ actionTimeout: 20_000 });
const clean = async () => {
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T19 %'`);
  await row(`DELETE FROM "organiser_links" WHERE "kind" IN (SELECT "code" FROM "programme_kinds" WHERE "name" LIKE 'E2E T19 %')`);
  await row(`DELETE FROM "programme_kinds" WHERE "name" LIKE 'E2E T19 %'`);
};
test.beforeAll(clean);
test.afterAll(clean);
const save = (page: Page) => page.locator(".prog-form > button[type=submit]").click();
const got = async (title: string) => (await row(`SELECT g."id", g."kind", g."reachAt", to_char(g."startsAt" + interval '330 minutes', 'HH24:MI') AS "start", k."name" AS "type" FROM "programmes" g JOIN "programme_kinds" k ON k."code" = g."kind" WHERE g."title" = $1`, [name(title)]))[0];

test("times: opens on the chosen one, AM and PM, the same time follows the start", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.goto("/programmes/new");
  await page.locator("#title").fill(name("times"));
  await page.locator("#date").fill(`${YEAR}-03-03`);
  const start = page.locator("#start");
  const reach = page.getByLabel("Be there by");
  await expect(start).toHaveValue("10:00 AM");
  await start.click();
  const sheet = page.getByRole("dialog", { name: "Choose the time" });
  await expect(sheet.getByRole("group", { name: "Hour" }).getByRole("button", { name: "10", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.getByRole("button", { name: "AM", exact: true })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("group", { name: "Hour" }).getByRole("button", { name: "6", exact: true }).click();
  await sheet.getByRole("group", { name: "Minutes" }).getByRole("button", { name: "35", exact: true }).click();
  await sheet.getByRole("button", { name: "PM", exact: true }).click();
  await sheet.getByRole("button", { name: "OK", exact: true }).click();
  await expect(start).toHaveValue("6:35 PM");
  // Empty opens on the official start; "=" takes it and follows it.
  await reach.click();
  await expect(sheet.locator(".time-now")).toHaveText("6:35 PM");
  await page.keyboard.press("Escape");
  await expect(reach).toHaveValue("");
  const same = page.getByRole("button", { name: "Same as the official start" });
  await same.click();
  await expect(reach).toHaveValue("6:35 PM");
  await start.fill("5 pm");
  await expect(reach).toHaveValue("5:00 PM");
  await save(page);
  await expect.poll(async () => (await got("times"))?.start).toBe("17:00");
  expect((await got("times")).reachAt).toBeNull();
  await page.waitForURL(/\/programmes\/[0-9a-f-]{36}$/);
  await expect(page.locator(".page-frame")).toContainText("5:00 PM");
  // Something that is no time is refused, and stays to be put right.
  await page.goto(`/programmes/${(await got("times")).id}/edit`);
  await start.fill("25:99");
  await save(page);
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("alertdialog").getByRole("button", { name: "OK", exact: true }).click();
  await expect(start).toHaveValue("25:99");
  errors();
});

test("types: added in the form and in Settings, renamed, taken off; old programmes keep it", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  const add = async (title: string, day: string, pick: () => Promise<void>) => {
    await page.goto("/programmes/new");
    await page.locator("#title").fill(name(title));
    await page.locator("#date").fill(`${YEAR}-04-${day}`);
    await pick();
    await save(page);
    await expect.poll(async () => (await got(title)) !== undefined).toBe(true);
  };
  await add("festival", "04", async () => {
    await page.getByText("+ Add a type").click();
    await save(page);
    await page.getByRole("alertdialog").getByRole("button", { name: "OK", exact: true }).click();
    await page.getByRole("textbox", { name: "Name of the type" }).fill(name("Festival"));
  });
  const first = await got("festival");
  expect(first.type).toBe(name("Festival"));
  // The next programme finds it among the others.
  await add("second", "05", () => page.getByText(name("Festival"), { exact: true }).click());
  expect((await got("second")).kind).toBe(first.kind);

  await page.goto("/settings/kinds");
  await page.getByRole("link", { name: "Add a type" }).click();
  await page.getByRole("textbox", { name: "Name of the type" }).fill(name("festival").toUpperCase());
  await page.getByRole("button", { name: "Add a type" }).click();
  await expect(page.getByText("This type is there already.")).toBeVisible();
  await page.goto(`/settings/kinds/${first.kind}`);
  await page.getByRole("textbox", { name: "Name of the type" }).fill(name("Utsavam"));
  await page.getByRole("button", { name: "Save", exact: true }).dblclick();
  await page.waitForURL(/\/settings\/kinds$/);
  await expect(page.getByText(name("Utsavam"))).toBeVisible();
  await page.goto(`/settings/kinds/${first.kind}`);
  await page.getByRole("button", { name: "Take this type off" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "OK", exact: true }).click();
  await page.waitForURL(/\/settings\/kinds$/);
  await expect(page.getByRole("link", { name: "Add a type" }).filter({ visible: true })).toBeVisible();
  // The type's own page, left a moment ago, stays hidden behind this one with the name on it.
  await expect(page.getByText(name("Utsavam")).filter({ visible: true })).toHaveCount(0);
  expect(await query(`SELECT 1 FROM "programme_kinds" WHERE "code" = $1 AND "active"`, [first.kind])).toHaveLength(0);
  await page.goto("/programmes/new");
  await expect(page.getByText(name("Utsavam"), { exact: true })).toHaveCount(0);
  await page.goto(`/programmes/${first.id}/edit`);
  await expect(page.getByLabel(name("Utsavam"))).toBeChecked();
  // "Private" is not one of those that can be changed.
  await page.goto("/settings/kinds/private");
  await expect(page.getByText("Page not found.")).toBeVisible();
  errors();
});
