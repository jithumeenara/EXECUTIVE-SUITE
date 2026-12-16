import { expect, test } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// A long licence warning in Malayalam used to run over the Call and WhatsApp buttons on a phone.
test.describe("staff list on a phone", () => {
  test.use({ storageState: authFile("superadmin"), viewport: { width: 360, height: 800 } });
  const name = `E2E Row driver ${Date.now()}`;
  let db: pg.Client;
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    // A run that was killed leaves its row, and a phone must belong to one person only.
    await db.query(`DELETE FROM drivers WHERE name LIKE 'E2E Row driver %'`);
    // The demo driver's sealed phone opens for any staff row, so the buttons show.
    await db.query(
      `INSERT INTO drivers (id, name, "phoneSealed", "categoryId", "isDriver", "licenceExpiry", "updatedAt")
       SELECT gen_random_uuid(), $1, d."phoneSealed", c.id, true, now() - interval '5 days', now()
       FROM drivers d, staff_categories c WHERE d."phoneSealed" IS NOT NULL AND c.drives LIMIT 1`,
      [name],
    );
  });
  test.afterAll(async () => {
    await db.query(`DELETE FROM drivers WHERE name = $1`, [name]);
    await db.end();
  });

  test("the licence warning stays clear of the call buttons", async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "es-lang", value: "ml", url: baseURL! }]);
    await page.goto("/settings/staff");
    const row = page.getByRole("listitem").filter({ hasText: name });
    const call = await row.locator("a[href^='tel:']").boundingBox();
    const texts = await row.locator("span.text-xs").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
    expect(texts.length).toBeGreaterThan(0);
    expect(Math.max(...texts)).toBeLessThanOrEqual(call!.x);
  });
});
