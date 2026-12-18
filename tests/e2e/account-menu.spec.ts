import { expect, test } from "@playwright/test";
import { demoLogin, freshIp } from "./helpers";

// The photo at the top right of the phone header opens a small menu: Profile and Sign out.

test.describe("account menu in the phone header", () => {
  // Own session, so signing out does not end the shared test session.
  test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 360, height: 800 }, extraHTTPHeaders: freshIp() });

  test("opens Profile, closes with Escape and signs out", async ({ page }) => {
    const { email, password } = demoLogin("pa");
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).not.toHaveURL(/\/login/);

    const header = page.getByRole("banner");
    const account = header.getByRole("button", { name: "Your account" });
    await expect(account).toHaveAttribute("aria-expanded", "false");

    // Escape closes it and gives the focus back.
    await account.click();
    await expect(account).toHaveAttribute("aria-expanded", "true");
    await expect(header.getByRole("button", { name: "Sign out" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(header.getByRole("button", { name: "Sign out" })).toBeHidden();
    await expect(account).toBeFocused();

    // A tap outside closes it too.
    await account.click();
    await page.getByRole("main").click({ position: { x: 10, y: 200 } });
    await expect(header.getByRole("link", { name: "Profile" })).toBeHidden();

    // Profile.
    await account.click();
    await header.getByRole("link", { name: "Profile" }).click();
    await expect(page).toHaveURL(/\/settings\/profile$/);
    await expect(header.getByRole("link", { name: "Profile" })).toBeHidden();

    // Sign out.
    await account.click();
    await header.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
  });
});
