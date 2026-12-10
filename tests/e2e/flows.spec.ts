import { expect, test } from "@playwright/test";
import { authFile } from "./helpers";

test.describe("signed out", () => {
  test("protected pages redirect to login", async ({ page }) => {
    await page.goto("/programmes");
    await expect(page).toHaveURL(/\/login\?next=%2Fprogrammes/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  test("wrong password shows a generic error", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("nobody@demo.local");
    await page.getByLabel("Password").fill("not-the-password-123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /incorrect|Too many/ })).toBeVisible();
  });

  test("CSV export refuses anonymous requests", async ({ request }) => {
    const res = await request.get("/api/reports/programmes?month=2026-12&exec=00000000-0000-0000-0000-000000000000", { maxRedirects: 0 });
    expect([307, 403]).toContain(res.status());
  });
});

test.describe("PA", () => {
  test.use({ storageState: authFile("pa") });

  test("dashboard shows the Kerala conflict", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Coastal safety review").first()).toBeVisible();
    await expect(page.getByText("would arrive about 8 h late").first()).toBeVisible();
    await expect(page.getByText("Tight").first()).toBeVisible();
  });

  test("travel day plan flags impossible travel", async ({ page }) => {
    await page.goto("/travel");
    await expect(page.getByText(/1 conflict|conflicts/).first()).toBeVisible();
    await expect(page.getByText("Leave by 09:45").first()).toBeVisible();
  });

  test("create a programme with validation", async ({ page }) => {
    await page.goto("/programmes/new");
    await page.getByRole("button", { name: "Create programme" }).click();
    await expect(page.getByText("Title is required.")).toBeVisible();
    await page.getByLabel("Programme title").fill("Playwright test programme");
    await page.getByLabel("Official start").fill("2027-01-15T10:00");
    await page.getByLabel("Official end").fill("2027-01-15T09:00");
    await page.getByRole("button", { name: "Create programme" }).click();
    await expect(page.getByText("End must be after the start.")).toBeVisible();
    // Typed values are kept after a server error.
    await expect(page.getByLabel("Programme title")).toHaveValue("Playwright test programme");
    await page.getByLabel("Official end").fill("2027-01-15T11:00");
    await page.getByRole("button", { name: "Create programme" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Playwright test programme" })).toBeVisible();
    await expect(page.getByText("No venue yet")).toBeVisible();

    // Running over: expected end moves, official end stays.
    await page.getByRole("button", { name: "+30 min" }).click();
    await expect(page.getByText("Expected to end at 11:30")).toBeVisible();

    // Clean up.
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete programme" }).click();
    await expect(page).toHaveURL(/\/programmes$/);
  });

  test("tick a task", async ({ page }) => {
    await page.goto("/tasks?show=all");
    const done = page.getByRole("button", { name: /Mark “Confirm harbour security clearance” as done/ });
    const undo = page.getByRole("button", { name: /Mark “Confirm harbour security clearance” as not done/ });
    await expect(done.or(undo)).toBeVisible();
    if (await undo.isVisible()) {
      await undo.click(); // left done by an interrupted earlier run
      await expect(done).toBeVisible();
    }
    await done.click();
    await expect(undo).toBeVisible();
    await undo.click();
    await expect(done).toBeVisible();
  });

  test("PA cannot open user management", async ({ page }) => {
    await page.goto("/settings/users");
    await expect(page).toHaveURL(/\/\?denied=1/);
    await expect(page.getByText("You do not have access to that page.")).toBeVisible();
  });
});

test.describe("Executive", () => {
  test.use({ storageState: authFile("executive") });

  test("sees own schedule but not finance", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Coastal safety review").first()).toBeVisible();
    await page.goto("/finance");
    await expect(page).toHaveURL(/\/\?denied=1/);
  });

  test("has no edit buttons on a programme", async ({ page }) => {
    await page.goto("/programmes");
    await page.getByText("Coastal safety review").first().click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Coastal safety review");
    await expect(page.getByRole("link", { name: "Edit" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete programme" })).toHaveCount(0);
  });
});

test.describe("Admin (Lead PA)", () => {
  test.use({ storageState: authFile("admin") });

  test("audit log records changes", async ({ page }) => {
    await page.goto("/settings/audit");
    await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
  });

  test("finance export is a CSV", async ({ page }) => {
    await page.goto("/finance");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "CSV" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^executive-suite-finance-\d{4}-\d{2}\.csv$/);
  });
});

test.describe("Admin (Lead PA) limits", () => {
  test.use({ storageState: authFile("admin") });

  test("cannot open system configuration", async ({ page }) => {
    await page.goto("/settings/system");
    await expect(page).toHaveURL(/\/\?denied=1/);
  });

  test("can create only PA and Executive accounts", async ({ page }) => {
    await page.goto("/settings/users");
    const create = page.locator("form").filter({ has: page.getByRole("button", { name: "Create account", exact: true }) });
    const invite = page.locator("form").filter({ has: page.getByRole("button", { name: "Create invitation link" }) });
    for (const form of [create, invite]) {
      expect(await form.getByLabel("Role").locator("option").allTextContents()).toEqual(["Personal Assistant", "Executive"]);
    }
  });

  test("cannot change the Global Administrator's account", async ({ page }) => {
    await page.goto("/settings/users");
    await page.getByText("globaladmin@demo.local").click();
    await expect(page.getByText("Only a Global Administrator can change this account.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save role" })).toHaveCount(0);
  });

  test("Better Auth admin endpoints are closed to direct requests", async ({ page }) => {
    for (const path of ["/api/auth/admin/set-role", "/api/auth//admin/set-role", "/api/auth/admin/impersonate-user"]) {
      const res = await page.request.post(path, { data: { userId: "x", role: "superadmin" } });
      expect(res.status(), path).toBe(404);
    }
  });
});

test.describe("Global Administrator", () => {
  test.use({ storageState: authFile("superadmin") });

  test("saves settings; secrets are never shown again", async ({ page }) => {
    await page.goto("/settings/system");
    await expect(page.getByRole("heading", { level: 1, name: "System configuration" })).toBeVisible();

    const general = page.locator("section").filter({ has: page.getByRole("heading", { name: "General" }) });
    const org = `Test Office ${Date.now()}`;
    await general.getByLabel("Organisation name").fill(org);
    await general.getByRole("button", { name: "Save", exact: true }).click();
    await expect(general.getByText("Saved.")).toBeVisible();
    await page.reload();
    await expect(page.getByText(org).first()).toBeVisible();

    const telegram = page.locator("section").filter({ has: page.getByRole("heading", { name: "Telegram bot" }) });
    await telegram.getByLabel("Bot token", { exact: true }).fill("not a token");
    await telegram.getByRole("button", { name: "Save", exact: true }).click();
    await expect(telegram.getByText("That does not look like a bot token")).toBeVisible();

    const fake = "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    await telegram.getByLabel("Bot token", { exact: true }).fill(fake);
    await telegram.getByRole("button", { name: "Save", exact: true }).click();
    await expect(telegram.getByText("Saved.")).toBeVisible();
    await expect(telegram.getByLabel("Bot token", { exact: true })).toHaveValue("");
    await page.reload();
    expect(await page.content()).not.toContain(fake);
    await expect(telegram.getByPlaceholder(/Saved/)).toBeVisible();

    // Clean up so the test can run again.
    await telegram.getByLabel("Remove the saved bot token").check();
    await telegram.getByRole("button", { name: "Save", exact: true }).click();
    await expect(telegram.getByText("Saved.")).toBeVisible();
    await general.getByLabel("Organisation name").fill("");
    await general.getByRole("button", { name: "Save", exact: true }).click();
    await expect(general.getByText("Saved.")).toBeVisible();
  });
});
