import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// A programme's status: one line with the next step, the rest under "More"; only one red button.
const run = Date.now();
const TITLE = `E2E Status ${run}`;
let db: pg.Client;
let id: string;

test.describe("status card", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ storageState: authFile("pa") });

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    const mine = (await db.query(`SELECT e.id FROM executives e JOIN executive_assignments x ON x."executiveId" = e.id JOIN "user" u ON u.id = x."userId" WHERE u.email = 'pa@demo.local' AND e.name NOT LIKE 'E2E%' LIMIT 1`)).rows[0].id;
    // Some days ago, so everything that happened can be recorded, and no other test's day is touched.
    const day = new Date(Date.now() + 330 * 60_000 - 23 * 86_400_000).toISOString().slice(0, 10);
    id = (await db.query(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'CONFIRMED', now()) RETURNING id`, [mine, TITLE, `${day}T04:30:00Z`, `${day}T05:30:00Z`])).rows[0].id;
  });
  test.afterAll(async () => {
    await db.query(`DELETE FROM programmes WHERE id = $1`, [id]);
    await db.end();
  });

  const card = (page: Page, name: string) => page.locator("section").filter({ has: page.getByRole("heading", { level: 2, name, exact: true }) });
  const tops = (page: Page, name: string, buttons: RegExp) =>
    card(page, name).locator(":scope button:visible").filter({ hasText: buttons }).evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().top)))]);
  const status = async () => (await db.query(`SELECT status, "expectedEnd" - "officialEnd" AS over FROM programmes WHERE id = $1`, [id])).rows[0];

  for (const [lang, title, steps] of [["en", "Status", /Mark/], ["ml", "സ്ഥിതി", /പുറപ്പെട്ടു|തുടങ്ങി/]] as const) {
    test(`on a phone the steps are one line and the minutes another (${lang})`, async ({ browser }) => {
      const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("pa"), viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
      await ctx.addCookies([{ name: "es-lang", value: lang, url: process.env.E2E_BASE_URL! }]);
      const page = await ctx.newPage();
      await page.goto(`/programmes/${id}`);
      await expect(card(page, title)).toBeVisible();
      expect(await tops(page, title, steps)).toHaveLength(1);
      expect(await tops(page, title, /^\+\d+/)).toHaveLength(1);
      // One solid red button: the next step. Cancelling is under "More".
      const fill = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-fill").trim());
      const red = await card(page, title).locator("button:visible, summary:visible").evaluateAll((els, hex) => {
        const probe = document.createElement("i");
        probe.style.color = hex;
        document.body.append(probe);
        const rgb = getComputedStyle(probe).color;
        probe.remove();
        return els.filter((e) => getComputedStyle(e).backgroundColor === rgb).length;
      }, fill);
      expect(red).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await ctx.close();
    });
  }

  test("other minutes on an old page: refused, and the popup says why", async ({ page }) => {
    await page.goto(`/programmes/${id}`);
    await page.getByRole("button", { name: "Another number of minutes" }).click();
    const popup = page.getByRole("dialog");
    await popup.getByLabel("Minutes").fill("45");
    // Meanwhile somebody else records 10 minutes.
    await db.query(`UPDATE programmes SET "expectedEnd" = "officialEnd" + interval '10 minutes' WHERE id = $1`, [id]);
    await popup.getByRole("button", { name: "Add" }).click();
    await expect(popup.getByRole("alert")).toContainText("11:10");
    expect((await status()).over).toMatchObject({ minutes: 10 });
    await db.query(`UPDATE programmes SET "expectedEnd" = NULL WHERE id = $1`, [id]);
  });

  test("other minutes, then postponed with a reason; the popup closes when it is saved", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(`/programmes/${id}`);
    await page.getByRole("button", { name: "Another number of minutes" }).click();
    const popup = page.getByRole("dialog");
    await popup.getByLabel("Minutes").fill("20");
    await popup.getByRole("button", { name: "Add" }).dblclick();
    await expect(page.getByText(/Expected to end at 11:20 \(20 min late\)/)).toBeVisible();
    await expect(popup).toBeHidden();
    expect((await status()).over).toMatchObject({ minutes: 20 }); // a double tap counts once

    await page.getByRole("button", { name: /change status/i }).click();
    await popup.getByText("Mark postponed").click();
    await popup.getByRole("button", { name: "Postpone programme" }).click();
    expect((await status()).status).toBe("CONFIRMED"); // no reason, nothing happens
    await popup.getByLabel("Reason for postponing").fill("The hall is not free");
    await popup.getByRole("button", { name: "Postpone programme" }).click();
    await expect(card(page, "Status").getByText("Postponed", { exact: true })).toBeVisible();
    await expect(popup).toBeHidden();
    expect((await status()).status).toBe("POSTPONED");
    expect(errors).toEqual([]);
  });
});
