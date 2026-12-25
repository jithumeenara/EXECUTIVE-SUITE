import { expect, test } from "@playwright/test";
import { signedInPage } from "./helpers";

// Phase 6 attack checks on the local test server only: file addresses that are not ids, paths that
// climb out of the upload folder, SQL in an id, and every new page and file without a login.

const odd = ["1%20OR%201=1", "..%2F..%2F.env", "%2e%2e%2f%2e%2e%2fpackage.json", "00000000-0000-0000-0000-000000000000", "'%3B%20DROP%20TABLE%20works%3B--"];

test("file routes and fund pages refuse odd ids and visitors", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await signedInPage(browser, "one");
  for (const id of odd) {
    const r = await page.request.get(`/api/files/${id}`);
    expect([400, 404]).toContain(r.status());
    expect(await r.text()).not.toMatch(/stack|prisma|at Object|DATABASE_URL/i);
  }
  // Pages stream in, so the answer is 200 with the not-found screen in it: look at what is shown.
  for (const id of odd.slice(0, 3)) {
    await page.goto(`/fund/work/${id}`);
    await expect(page.getByText(/could not be found|not found/i).first()).toBeVisible();
    await expect(page.locator(".work-page")).toHaveCount(0);
  }
  const visitor = await browser.newPage();
  expect((await visitor.request.get("/api/member-photo")).status()).toBe(401);
  expect((await visitor.request.get("/api/files/00000000-0000-0000-0000-000000000000")).status()).toBe(401);
  for (const path of ["/fund", "/profile", "/setup", "/settings/funds", "/settings/stages", "/settings/officers", "/settings/election", "/fund/work/new"]) {
    await visitor.goto(path);
    await expect(visitor).toHaveURL(/\/login/);
  }
  await visitor.close();
});
