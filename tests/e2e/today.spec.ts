import { expect, test } from "@playwright/test";
import { authFile } from "./helpers";

// The new main places: Today · Schedule · Staff · Money (· More), and the Staff list.
test.describe("Today and Staff", () => {
  test.describe("PA", () => {
    test.use({ storageState: authFile("pa") });

    test("main places on the side bar, the rest under More", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/");
      const main = page.getByRole("navigation", { name: "Main" });
      for (const name of ["Today", "Schedule", "Staff", "Money", "All programmes", "Travel", "Settings"]) {
        await expect(main.getByRole("link", { name, exact: true })).toBeVisible();
      }
      await expect(page.getByText("Where Hon. Executive (demo) is now")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Today's programmes" })).toBeVisible();
    });

    test("Staff lists office staff and drivers, with call buttons", async ({ page }) => {
      await page.goto("/staff");
      await expect(page.getByRole("heading", { level: 1, name: "Staff" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Office staff" })).toBeVisible();
      await expect(page.getByText("Anu (PA)").first()).toBeVisible();
      await expect(page.getByText(/Primary PA for Hon\. Executive \(demo\)/)).toBeVisible();
      await expect(page.getByRole("heading", { name: "Drivers" })).toBeVisible();
      await expect(page.getByRole("link", { name: /^Call Renjith/ })).toHaveAttribute("href", /^tel:/);
      // A PA sees only PAs on their own executives: never the administrators.
      const people = page.getByRole("region", { name: "Office staff" });
      await expect(people.getByText("Global Admin")).toHaveCount(0);
      await expect(people.getByText("Lead PA (Admin)")).toHaveCount(0);
      // A PA may add staff without a login, but not logins.
      await page.getByRole("link", { name: "Add staff" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Add staff" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Add them under Users and roles" })).toHaveCount(0);
    });

    test("Today in Malayalam", async ({ page, context }) => {
      await context.addCookies([{ name: "es-lang", value: "ml", domain: "localhost", path: "/" }]);
      await page.goto("/");
      await expect(page.getByText("Hon. Executive (demo) ഇപ്പോൾ എവിടെ")).toBeVisible();
      await expect(page.getByRole("heading", { name: "ഇന്നത്തെ പരിപാടികൾ" })).toBeVisible();
      await page.goto("/staff");
      await expect(page.getByRole("heading", { level: 1, name: "സ്റ്റാഫ്" })).toBeVisible();
    });
  });

  test.describe("Admin", () => {
    test.use({ storageState: authFile("admin") });

    test("an administrator sees every office account and may add logins", async ({ page }) => {
      await page.goto("/staff");
      const people = page.getByRole("region", { name: "Office staff" });
      await expect(people.getByText("Global Admin", { exact: true })).toBeVisible();
      await expect(people.getByText("Anu (PA)", { exact: true })).toBeVisible();
      await page.getByRole("link", { name: "Add staff" }).click();
      await expect(page.getByRole("link", { name: "Add them under Users and roles" })).toHaveAttribute("href", "/settings/users");
    });
  });

  test.describe("Executive", () => {
    test.use({ storageState: authFile("executive") });

    test("sees Today and Schedule only, and cannot open Staff", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      const bottom = page.getByRole("navigation", { name: "Main" });
      await expect(bottom.getByRole("link", { name: "Today" })).toBeVisible();
      await expect(bottom.getByRole("link", { name: "Schedule" })).toBeVisible();
      await expect(bottom.getByRole("link", { name: "Staff" })).toHaveCount(0);
      await expect(bottom.getByRole("link", { name: "Money" })).toHaveCount(0);
      await page.goto("/staff");
      await expect(page).not.toHaveURL(/\/staff/);
    });
  });
});
