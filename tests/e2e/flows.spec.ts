import { expect, test } from "@playwright/test";
import { authFile, openAddUser, openInvite } from "./helpers";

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
    await expect(page.getByRole("link", { name: "Coastal safety review" }).first()).toBeVisible();
    // Alerts are one line; tapping one opens what to do.
    const alert = page.getByText("Can't reach “Public meeting” on time (8 h late)").first();
    await expect(alert).toBeVisible();
    await expect(page.getByText("Ask to move “Public meeting”.").first()).toBeHidden();
    await alert.click();
    await expect(page.getByText(/Travel takes 9 h, but there is only 1 h between them\. Ask to move “Public meeting”\./).first()).toBeVisible();
    await expect(page.getByText("Tight").first()).toBeVisible();
  });

  test("calendar in Malayalam: alerts in one line, all of them with one tap", async ({ page, context }) => {
    await context.addCookies([{ name: "es-lang", value: "ml", domain: "localhost", path: "/" }]);
    await page.goto("/calendar");
    await expect(page.getByRole("heading", { name: "ഷെഡ്യൂൾ", level: 1 })).toBeVisible();
    const alerts = page.getByRole("main").locator("details:has(> summary .alert-shake)");
    await expect(alerts.locator("summary").getByText("“Public meeting” സമയത്ത് എത്തില്ല (8 മണിക്കൂർ വൈകും)")).toBeVisible();
    await alerts.locator("summary").click();
    await expect(alerts.getByRole("listitem").getByText("സമയം കുറവ്").first()).toBeVisible();
    // No sideways scrolling on a phone-width screen.
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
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

    // A programme on a later day: what happened (started, running over) cannot be recorded yet.
    await expect(page.getByText(/Started and completed can be recorded from/)).toBeVisible();
    await expect(page.getByRole("button", { name: "+30 min" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Mark ongoing" })).toHaveCount(0);

    // Clean up.
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete programme" }).click();
    await expect(page).toHaveURL(/\/programmes$/);
  });

  test("a completed programme cannot be moved to a later day", async ({ page }) => {
    await page.goto("/programmes/new");
    await page.getByLabel("Programme title").fill("E2E held on a past day");
    await page.getByLabel("Official start").fill("2026-03-10T10:00");
    await page.getByLabel("Official end").fill("2026-03-10T11:00");
    await page.getByRole("button", { name: "Create programme" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "E2E held on a past day" })).toBeVisible();
    const url = page.url();
    await page.getByRole("button", { name: "Mark ongoing" }).click();
    await page.getByRole("button", { name: "Mark completed" }).click();
    await expect(page.getByText("Completed").first()).toBeVisible();

    await page.goto(`${url}/edit`);
    await page.getByLabel("Official start").fill("2027-01-20T10:00");
    await page.getByLabel("Official end").fill("2027-01-20T11:00");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "cannot be moved to a later day" })).toBeVisible();

    // Clean up (Global Admin, Admin or Primary PA may delete a completed programme).
    await page.goto(url);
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
    await expect(page.getByRole("link", { name: "Coastal safety review" }).first()).toBeVisible();
    await page.goto("/finance");
    await expect(page).toHaveURL(/\/\?denied=1/);
  });

  test("has no edit buttons on a programme", async ({ page }) => {
    await page.goto("/programmes");
    await page.getByRole("link", { name: "Coastal safety review" }).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Coastal safety review");
    await expect(page.getByRole("link", { name: "Edit" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete programme" })).toHaveCount(0);
  });
});

test.describe("Admin (Lead PA)", () => {
  test.use({ storageState: authFile("admin") });

  // 17 Dec 2026: the audit log is the Global Administrator's alone.
  test("has no audit log", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { level: 1, name: "Settings" }).filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Audit log/ })).toHaveCount(0);
    await page.goto("/settings/audit");
    await expect(page).not.toHaveURL(/\/settings\/audit/);
    expect((await page.request.get("/api/audit/export", { maxRedirects: 0 })).status()).toBe(403);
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
    const create = await openAddUser(page);
    expect(await create.getByLabel("Role").locator("option").allTextContents()).toEqual(["Personal Assistant", "Executive"]);
    await page.keyboard.press("Escape");
    await expect(create).toBeHidden();
    const invite = await openInvite(page);
    expect(await invite.getByLabel("Role").locator("option").allTextContents()).toEqual(["Personal Assistant", "Executive"]);
  });

  // The Global Administrator is hidden from everybody else (tests/e2e/hidden-global-admin.spec.ts has the rest).
  test("does not see the Global Administrator's account", async ({ page }) => {
    await page.goto("/settings/users");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("globaladmin@demo.local")).toHaveCount(0);
    await page.goto("/settings/users?q=globaladmin");
    await expect(page.getByText("globaladmin@demo.local")).toHaveCount(0);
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

    const fake = "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"; // secret-scan: example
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
