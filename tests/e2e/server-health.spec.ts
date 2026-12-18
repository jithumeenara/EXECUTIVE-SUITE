import { expect, test } from "@playwright/test";
import { authFile } from "./helpers";

// Server health on the System page: here no backups are set up, which is said and not shown as fine.
test.describe("server health", () => {
  test("the Global Administrator sees it, in both languages, also on a phone", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("superadmin"), viewport: { width: 360, height: 800 } });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto("/settings/system");
    const card = page.locator("#section-health");
    await expect(card.getByRole("heading", { name: "Server health" })).toBeVisible();
    await expect(card.getByText("Last backup")).toBeVisible();
    await expect(card.getByText("Not set up here")).toHaveCount(4);
    await expect(card.getByText("All well")).toHaveCount(0);
    await expect(card.getByText(/^\d+%$/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await ctx.addCookies([{ name: "es-lang", value: "ml", url: process.env.E2E_BASE_URL! }]);
    await page.reload();
    await expect(card.getByRole("heading", { name: "സെർവറിന്റെ നില" })).toBeVisible();
    expect(errors).toEqual([]);
    await ctx.close();
  });
  test("an Admin does not get the page", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("admin") });
    const page = await ctx.newPage();
    await page.goto("/settings/system");
    await expect(page).toHaveURL(/denied=1/);
    await expect(page.locator("#section-health")).toHaveCount(0);
    await ctx.close();
  });
});
