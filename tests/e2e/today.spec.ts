import { expect, test } from "@playwright/test";
import { authFile } from "./helpers";

// The main places: Today · Schedule · Travel · Tasks (· More); Money and Staff are under More (Staff: administrators).
test.describe("Today and Staff", () => {
  test.describe("PA", () => {
    test.use({ storageState: authFile("pa") });

    test("main places on the side bar, the rest under More", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/");
      const main = page.getByRole("navigation", { name: "Main" });
      for (const name of ["Today", "Schedule", "Travel", "Tasks", "Money", "All programmes", "Settings"]) {
        await expect(main.getByRole("link", { name, exact: true })).toBeVisible();
      }
      // Staff is not a main place: it lives in Settings (administrators).
      await expect(main.getByRole("link", { name: "Staff", exact: true })).toHaveCount(0);
      await expect(page.getByText("Where Hon. Executive (demo) is now")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Today's programmes" })).toBeVisible();
    });

    test("phone bar: Today, Schedule, Travel, Tasks and More; Money under More", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      const bottom = page.getByRole("navigation", { name: "Main" });
      for (const name of ["Today", "Schedule", "Travel", "Tasks", "More"]) await expect(bottom.getByRole("link", { name, exact: true })).toBeVisible();
      await expect(bottom.getByRole("link", { name: "Money", exact: true })).toHaveCount(0);
      await bottom.getByRole("link", { name: "More", exact: true }).click();
      await expect(page.getByRole("link", { name: /^Money/ }).first()).toBeVisible();
      await expect(page.getByRole("link", { name: /^Staff/ })).toHaveCount(0);
    });

    test("Staff is in Settings for administrators only", async ({ page }) => {
      await page.goto("/settings");
      await expect(page.getByRole("link", { name: /^Staff/ })).toHaveCount(0);
      await page.goto("/settings/staff");
      await expect(page).not.toHaveURL(/\/settings\/staff/);
      // The old address is gone for a PA too.
      await page.goto("/staff");
      await expect(page).not.toHaveURL(/\/staff/);
    });

    test("Today in Malayalam", async ({ page, context }) => {
      await context.addCookies([{ name: "es-lang", value: "ml", domain: "localhost", path: "/" }]);
      await page.goto("/");
      await expect(page.getByText("Hon. Executive (demo) ഇപ്പോൾ എവിടെ")).toBeVisible();
      await expect(page.getByRole("heading", { name: "ഇന്നത്തെ പരിപാടികൾ" })).toBeVisible();
    });
  });

  test.describe("Admin", () => {
    test.use({ storageState: authFile("admin") });

    test("Settings → Staff lists everyone, with call buttons", async ({ page }) => {
      // Staff is under More on the phone, and in Settings.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/more");
      await expect(page.getByRole("link", { name: /^Staff/ }).first()).toHaveAttribute("href", "/settings/staff");
      await page.goto("/settings");
      await page.getByRole("link", { name: /^Staff/ }).first().click();
      await expect(page).toHaveURL(/\/settings\/staff$/);
      await expect(page.getByRole("heading", { level: 1, name: "Staff" })).toBeVisible();
      await expect(page.getByText(/Primary PA for Hon\. Executive \(demo\)/)).toBeVisible();
      await expect(page.getByRole("heading", { name: "Drivers" })).toBeVisible();
      await expect(page.getByRole("link", { name: /^Call Renjith/ })).toHaveAttribute("href", /^tel:/);
      const people = page.getByRole("region", { name: "Staff", exact: true });
      // The Global Administrator is not shown to anybody else.
      await expect(people.getByText("Global Admin", { exact: true })).toHaveCount(0);
      await expect(people.getByText("Anu (PA)", { exact: true })).toBeVisible();
      await page.getByRole("link", { name: "Add staff" }).click();
      await expect(page.getByRole("link", { name: "Add them under Users and roles" })).toHaveAttribute("href", "/settings/users");
    });
  });

  test.describe("Executive", () => {
    test.use({ storageState: authFile("executive") });

    test("sees Today, Schedule, Travel and Tasks, and cannot open Staff", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      const bottom = page.getByRole("navigation", { name: "Main" });
      await expect(bottom.getByRole("link", { name: "Today" })).toBeVisible();
      await expect(bottom.getByRole("link", { name: "Schedule" })).toBeVisible();
      await expect(bottom.getByRole("link", { name: "Travel" })).toBeVisible();
      await expect(bottom.getByRole("link", { name: "Tasks" })).toBeVisible();
      await expect(bottom.getByRole("link", { name: "Staff" })).toHaveCount(0);
      await expect(bottom.getByRole("link", { name: "Money" })).toHaveCount(0);
      await page.goto("/settings/staff");
      await expect(page).not.toHaveURL(/\/settings\/staff/);
    });
  });
});
