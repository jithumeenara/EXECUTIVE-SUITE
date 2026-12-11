import { expect, test } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

test.describe("settings menu", () => {
  test("desktop: inside Settings the side bar shows the Settings menu, with a way back", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: authFile("superadmin"), viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/");
    const aside = page.locator("aside");
    await expect(aside.getByRole("navigation", { name: "Main" })).toBeVisible();
    await aside.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    // The main menu gives way to the Settings menu, grouped and in order.
    const menu = aside.getByRole("navigation", { name: "Settings" });
    await expect(menu).toBeVisible();
    await expect(aside.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    for (const group of ["Your account", "Administration", "System"]) await expect(menu.getByRole("list", { name: group })).toBeVisible();
    await menu.getByRole("link", { name: "Sign-in and security" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Sign-in and security" })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Sign-in and security" })).toHaveAttribute("aria-current", "page");
    await menu.getByRole("link", { name: "Back to the app" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(aside.getByRole("navigation", { name: "Main" })).toBeVisible();
    await ctx.close();
  });

  test("phone: Settings is a list, one row per section; a PA sees only their own account", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: authFile("pa"), viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto("/settings");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 2 })).toHaveText(["Your account"]);
    for (const label of ["Profile", "Sign-in and security", "Telegram"]) await expect(main.getByRole("link", { name: new RegExp(label) })).toBeVisible();
    await expect(main.getByRole("link", { name: /Users and roles|System configuration|Audit log/ })).toHaveCount(0);
    await main.getByRole("link", { name: /Telegram/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Telegram" })).toBeVisible();
    await page.getByRole("link", { name: "← Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    // Administration pages still refuse a PA, whatever the menu shows.
    await page.goto("/settings/system");
    await expect(page.getByRole("heading", { level: 1, name: "System configuration" })).toHaveCount(0);
    await ctx.close();
  });
});

test.describe("venue search in the programme form", () => {
  test.use({ storageState: authFile("pa") });

  test("typing narrows the venue list; the chosen venue stays", async ({ page }) => {
    const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    try {
      await db.query(`DELETE FROM venues WHERE name LIKE 'E2E Venue %'`);
      // Enough venues for the search box to appear.
      for (const [name, district] of [["E2E Venue Alappuzha Beach", "Alappuzha"], ["E2E Venue Kottayam Hall", "Kottayam"], ["E2E Venue Thrissur Grounds", "Thrissur"]]) {
        await db.query(`INSERT INTO venues (id, name, district, "updatedAt") VALUES (gen_random_uuid(), $1, $2, now())`, [name, district]);
      }
      await page.goto("/programmes/new");
      const venue = page.getByLabel("Venue", { exact: true });
      const search = page.getByLabel("Search venues");
      await venue.selectOption({ label: "Neendakara Harbour (Kollam)" });
      await search.fill("thrissur");
      await expect(page.getByText("1 venue matches")).toBeVisible();
      // Only the match, plus the venue already chosen (and the empty choice).
      await expect(venue.locator("option")).toHaveText(["Choose a venue", "Neendakara Harbour (Kollam)", "E2E Venue Thrissur Grounds (Thrissur)"]);
      await expect(venue).toHaveValue(/[0-9a-f-]{36}/);
      await venue.selectOption({ label: "E2E Venue Thrissur Grounds (Thrissur)" });
      await search.fill("nothing like this");
      await expect(page.getByText("No venue matches")).toBeVisible();
      await search.fill("");
      await expect(venue.locator("option", { hasText: "Varkala Municipal Hall" })).toHaveCount(1);
      await expect(venue.locator("option:checked")).toHaveText("E2E Venue Thrissur Grounds (Thrissur)");
    } finally {
      await db.query(`DELETE FROM venues WHERE name LIKE 'E2E Venue %'`);
      await db.end();
    }
  });
});
