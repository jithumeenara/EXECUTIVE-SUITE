import { expect, test, type Page } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage } from "./helpers";

// The dashboard (owner, 25 Dec 2026): greeting, running clock, the fund and the counts as they are in
// the database, Today one tap away, and each login's own choice of what the app opens with.

const one = async <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => (await query<T>(sql, p))[0];
const view = async (who: "one" | "two") => (await one<{ v: string }>(`SELECT "homeView" AS "v" FROM "user" WHERE "username" = $1`, [login(who).username])).v;
const setView = (who: "one" | "two", v: string) => query(`UPDATE "user" SET "homeView" = $2 WHERE "username" = $1`, [login(who).username, v]);
const tile = (page: Page, label: string) => page.locator(".dash-tile").filter({ hasText: label }).locator("b");
const inr = (n: number) => n.toLocaleString("en-IN");
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.afterAll(async () => {
  await setView("one", "today");
  await setView("two", "today");
});

test("greets, the clock runs, the figures are the database's, and Today is one tap away", async ({ browser }) => {
  test.setTimeout(180_000);
  await setView("one", "dashboard");
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const hero = page.locator(".dash-hero:visible");
  await expect(hero.getByRole("heading")).toHaveText(/^Good (morning|afternoon|evening), .+/);
  await expect(hero.locator("time")).toHaveText(/^\d{1,2}:\d{2}\d{2}(AM|PM)$/);
  const before = await hero.locator("time").innerText();
  await expect.poll(() => hero.locator("time").innerText()).not.toBe(before);
  // India's date, whatever the phone's clock is set to.
  const ist = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata" }).format(new Date());
  await expect(hero).toContainText(ist);

  const m = await one<{ a: string; p: string }>(`SELECT
    (SELECT count(*) FROM "programmes" g, "members" m WHERE g."status" = 'attended' AND (g."invitation" IS NULL OR g."invitation" = 'accepted') AND ((g."startsAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')::date BETWEEN m."termFrom" AND m."termTo") AS "a",
    (SELECT count(*) FROM "todos" WHERE "doneAt" IS NULL) AS "p"`);
  await expect(tile(page, "Programmes attended")).toHaveText(inr(Number(m.a)));
  await expect(tile(page, "Promises to do")).toHaveText(inr(Number(m.p)));
  await expect(page.locator(".dash-week a")).toHaveCount(7);
  expect(await fits(page)).toBe(true);

  const bar = page.locator(".main-nav");
  await expect(bar.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
  const tabs = page.locator(".page-head:visible .tabs");
  await tabs.getByRole("link", { name: "Today", exact: true }).click();
  await expect(page).toHaveURL(/\?tab=day$/);
  await expect(page.getByRole("heading", { name: "Today's programmes" })).toBeVisible();
  await tabs.getByRole("link", { name: "Dashboard" }).click();
  await expect(hero).toBeVisible();

  // The same sums as the fund page says for the term.
  const spent = page.locator(".dash-fund:visible .st-done b").last();
  if (await spent.count()) {
    const said = await spent.innerText();
    if ((await query(`SELECT 1 FROM "funds" WHERE "active"`)).length === 1) {
      await page.goto("/fund?tab=term");
      await expect(page.locator(".fund-kv:visible .st-done b")).toHaveText(said);
    }
  }
  for (const [w, h] of [[820, 1180], [1280, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/");
    await expect(hero).toBeVisible();
    expect(await fits(page), String(w)).toBe(true);
  }
  // With "Reduce motion" the specks stand still, and the clock still runs.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(hero).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
  clean();
});

test("each login chooses what the app opens with; nobody else's changes", async ({ browser }) => {
  test.setTimeout(120_000);
  await setView("one", "dashboard");
  await setView("two", "dashboard");
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto("/settings");
  const pick = page.getByRole("group", { name: "Open the app with" });
  await expect(pick.getByRole("button", { name: "Dashboard" })).toHaveAttribute("aria-pressed", "true");
  await pick.getByRole("button", { name: "Today" }).click();
  await expect(pick.getByRole("button", { name: "Today" })).toHaveAttribute("aria-pressed", "true");
  expect([await view("one"), await view("two")]).toEqual(["today", "dashboard"]);
  await page.locator(".main-nav").getByRole("link", { name: "Today", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Today's programmes" })).toBeVisible();
  await expect(page.locator(".dash-hero:visible")).toHaveCount(0);
  await page.locator(".page-head:visible .tabs").getByRole("link", { name: "Dashboard" }).click();
  await expect(page.locator(".dash-hero:visible")).toBeVisible();
  // The database takes nothing else.
  await expect(setView("one", "x")).rejects.toThrow(/user_home_view_check/);
  clean();
});
