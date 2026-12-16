import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// Alerts: one line on every page, the numbers of red and amber in one badge, the icons always shaking a little; a tap shows them all. The travel
// between two programmes is one line too.
const run = Date.now();
const DAY = "2027-09-15";
const A = `E2E Bar first programme with a long name ${run}`;
const B = `E2E Bar second programme with a long name ${run}`;
let db: pg.Client;
const ids: string[] = [];

test.describe("alerts in one line", () => {
  test.use({ storageState: authFile("pa") });

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    const mine = (await db.query(`SELECT e.id FROM executives e JOIN executive_assignments x ON x."executiveId" = e.id JOIN "user" u ON u.id = x."userId" WHERE u.email = 'pa@demo.local' AND e.name NOT LIKE 'E2E%' LIMIT 1`)).rows[0].id;
    // They overlap (red) and have no place (amber, twice).
    for (const [title, from, to] of [[A, "04:30", "05:30"], [B, "05:15", "06:15"]]) {
      ids.push((await db.query(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'PLANNED', now()) RETURNING id`, [mine, title, `${DAY}T${from}:00Z`, `${DAY}T${to}:00Z`])).rows[0].id);
    }
  });
  test.afterAll(async () => {
    await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[])`, [ids]);
    await db.end();
  });

  const bar = (page: Page) => page.getByRole("main").locator("summary:has(.alert-shake)");
  const moving = (page: Page) => bar(page).locator(".alert-shake").evaluateAll((els) => els.map((e) => getComputedStyle(e).animationName));

  for (const [where, path] of [["Schedule", `/calendar?view=day&date=${DAY}`], ["Travel", `/travel?date=${DAY}`], ["the programme", "/programmes/"]] as const) {
    test(`${where}: one line on a phone, then everything with one tap`, async ({ browser }) => {
      for (const lang of ["en", "ml"]) {
        const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("pa"), viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
        await ctx.addCookies([{ name: "es-lang", value: lang, url: process.env.E2E_BASE_URL! }]);
        const page = await ctx.newPage();
        await page.goto(path === "/programmes/" ? path + ids[0] : path);
        await expect(bar(page)).toHaveCount(1);
        const box = (await bar(page).boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeLessThanOrEqual(50);
        expect(await moving(page)).toEqual(["alert-shake", "alert-shake"]); // red and amber
        await expect(bar(page).locator("svg.lucide-octagon-alert + span")).toHaveText("1");
        await expect(bar(page).locator("svg.lucide-triangle-alert + span")).toHaveText(/^[1-9]$/);
        const list = page.getByRole("main").locator("details:has(> summary .alert-shake) > ul");
        await expect(list).toBeHidden();
        await bar(page).tap();
        await expect(list).toContainText(A);
        await expect(list.getByRole("listitem").first()).toContainText(lang === "en" ? "overlap" : "ഒരേ സമയത്ത്"); // the clash first
        expect(await moving(page)).toEqual(["alert-shake", "alert-shake"]); // still moving
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        await ctx.close();
      }
    });
  }

  test("the travel between two programmes is one line, on a phone too", async ({ browser }) => {
    for (const lang of ["en", "ml"]) {
      const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("pa"), viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
      await ctx.addCookies([{ name: "es-lang", value: lang, url: process.env.E2E_BASE_URL! }]);
      const page = await ctx.newPage();
      await page.goto(`/calendar?view=day&date=${DAY}`);
      const row = page.getByRole("main").locator('details:has(button[aria-haspopup="dialog"]) > summary').first();
      expect((await row.boundingBox())!.height).toBeLessThanOrEqual(46);
      await ctx.close();
    }
  });

  test("nothing moves when the device asks for less motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/calendar?view=day&date=${DAY}`);
    await expect(bar(page)).toBeVisible();
    expect(await moving(page)).toEqual(["none", "none"]);
  });
});
