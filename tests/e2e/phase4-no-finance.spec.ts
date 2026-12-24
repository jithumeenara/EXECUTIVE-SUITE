import { expect, test } from "@playwright/test";
import { signedInPage } from "./helpers";

// Phase 4 (REBUILD.md section 4): the old staff money is in no menu, page, route, report or export.
// The old addresses answer "not found", also for a signed-in login.

const OLD = [
  "/finance",
  "/finance/mine",
  "/finance/print",
  "/finance/staff",
  "/finance/export",
  "/finance/advances/new",
  "/finance/expenses/new",
  "/reports/expenses",
  "/api/finance/export",
  "/api/receipts/x",
];

test("the old finance addresses are not found, signed in or not", async ({ browser, request }) => {
  test.setTimeout(300_000);
  for (const path of OLD) {
    const r = await request.get(path, { maxRedirects: 0 });
    expect([404, 307], path).toContain(r.status());
  }

  const page = await signedInPage(browser, "one");
  for (const path of OLD) {
    const r = await page.request.get(path, { maxRedirects: 0 });
    expect(r.status(), path).toBe(404);
  }

  for (const path of ["/more", "/settings", "/reports"]) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("a[href*='finance'], a[href*='expense'], a[href*='advance']")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/finance|advance|expense/i);
  }
  await page.context().close();
});
