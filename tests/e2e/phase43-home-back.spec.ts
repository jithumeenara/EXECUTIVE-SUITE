import { expect, test, type Page } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// Home is one tap away from every page, and "back" really goes back (owner, 1 Jan 2027).
const TITLE = "E2E T43 meeting";
const day = new Date(Date.now() + 330 * 60_000 + 9 * 86_400_000).toISOString().slice(0, 10);
const clear = () => query(`DELETE FROM "programmes" WHERE "title" = $1`, [TITLE]);
let id = "";

test.beforeAll(async () => {
  await clear();
  id = (await query<{ id: string }>(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, $2::timestamp, $2::timestamp + interval '1 hour', now()) RETURNING "id"`, [TITLE, `${day} 06:00`]))[0].id;
});
test.afterAll(clear);

const bar = (page: Page) => page.locator(".main-nav");
const steps = (page: Page) => page.evaluate(() => (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation.currentEntry.index);

test("the bar stands on the inner pages of the phone, not on a form, and home is one tap", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  for (const to of [`/calendar/${day}`, `/programmes/${id}`, `/programmes/${id}/trip`]) {
    await page.goto(to);
    await expect(bar(page)).toBeVisible();
    // The end of the page is not under the bar.
    const free = await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const top = document.querySelector(".main-nav")!.getBoundingClientRect().top;
      const all = [...document.querySelectorAll<HTMLElement>("main a, main button, main input")].filter((e) => e.offsetParent && getComputedStyle(e).position !== "fixed" && !e.closest("dialog, .fab, .work-foot"));
      return Math.max(0, ...all.map((e) => e.getBoundingClientRect().bottom)) <= top;
    });
    expect(free, to).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await bar(page).getByRole("link").first().click();
  await page.waitForURL(/\/$/);
  for (const to of ["/programmes/new", `/programmes/${id}/edit`]) {
    await page.goto(to);
    await expect(page.locator("#title")).toBeVisible();
    await expect(bar(page)).toBeHidden();
  }
  clean();
});

test("the arrow goes back and does not add pages to go through again", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/calendar");
  await page.goto(`/calendar/${day}`);
  const start = await steps(page);
  const back = page.locator(".head-back:visible");
  for (let n = 0; n < 3; n += 1) {
    await page.getByRole("link", { name: new RegExp(TITLE) }).first().click();
    await page.waitForURL(new RegExp(`/programmes/${id}`));
    await expect(page.locator("h1.prog-title:visible")).toBeVisible();
    await back.click();
    await page.waitForURL(new RegExp(`/calendar/${day}$`));
    await expect(page.getByRole("link", { name: new RegExp(TITLE) }).first()).toBeVisible();
    expect(await steps(page)).toBe(start);
  }
  // What changed meanwhile is there after going back.
  await page.getByRole("link", { name: new RegExp(TITLE) }).first().click();
  await page.waitForURL(new RegExp(`/programmes/${id}`));
  await query(`UPDATE "programmes" SET "title" = $2 WHERE "id" = $1::uuid`, [id, `${TITLE} moved`]);
  await back.click();
  await expect(page.getByRole("link", { name: /E2E T43 meeting moved/ }).first()).toBeVisible();
  await query(`UPDATE "programmes" SET "title" = $2 WHERE "id" = $1::uuid`, [id, TITLE]);
  // Opened straight from a link: the arrow still leads to the day, and takes this page's place.
  const fresh = await signedInPage(browser, "one");
  await fresh.goto(`/programmes/${id}`);
  const at = await steps(fresh);
  await fresh.locator(".head-back:visible").click();
  await fresh.waitForURL(/\/calendar|\/programmes$/);
  expect(await steps(fresh)).toBe(at);
  clean();
});
