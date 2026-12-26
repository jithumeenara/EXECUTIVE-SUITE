import { expect, test } from "@playwright/test";
import { signedInPage } from "./helpers";

// Found on 26 Dec 2026: right after signing in, the home page sometimes stayed empty. The answer of the
// sign-in is played from a kept session here, because only 5 sign-ins a minute are allowed.

test("the home page opens after signing in, every time", async ({ browser }) => {
  test.setTimeout(300_000);
  const ga = await signedInPage(browser, "ga");
  await ga.goto("/");
  await expect(ga.locator(".me-btn:visible")).toBeVisible({ timeout: 60_000 });
  const { cookies } = await ga.context().storageState();
  for (let i = 1; i <= 15; i++) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto("/login");
    await page.route("**/api/auth/sign-in/username", async (route) => {
      await ctx.addCookies(cookies);
      await route.fulfill({ json: { token: "x", user: { id: "x" } } });
    });
    await page.getByLabel("User name", { exact: true }).fill("somebody");
    await page.getByLabel("Password").fill("not used here");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator(".me-btn:visible"), `sign-in ${i}`).toBeVisible();
    await ctx.close();
  }
});
