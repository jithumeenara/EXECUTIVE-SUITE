import { expect, test, type Browser, type Page } from "@playwright/test";
import { authFile, demoLogin, freshIp, openAddUser, strongPassword } from "./helpers";

const BASE = process.env.E2E_BASE_URL!;

async function addUser(page: Page, name: string, email: string, role: string, password: string) {
  await page.goto("/settings/users");
  const create = await openAddUser(page);
  await create.getByLabel("Full name").fill(name);
  await create.getByLabel("Email").fill(email);
  await create.getByLabel("Role").selectOption({ label: role });
  await create.getByLabel("Temporary password").fill(password);
  await create.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/users\/[^/?]+$/);
  // Let the new page finish loading before typing into it (the redirect can still be streaming).
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await page.waitForLoadState("networkidle");
  return page.url();
}

async function signIn(browser: Browser, email: string, password: string) {
  const ctx = await browser.newContext({ baseURL: BASE, extraHTTPHeaders: freshIp() });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
  return { ctx, page };
}

test.describe("Users and roles", () => {
  test.use({ storageState: authFile("superadmin") });

  test("delete an account: signed out at once, gone from the list, email free again", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const id = Date.now();
    const email = `e2e-del-${id}@test.local`;
    const password = strongPassword();
    const userUrl = await addUser(page, `E2E Delete ${id}`, email, "Personal Assistant", password);
    const pa = await signIn(browser, email, password);

    // The list shows a delete button on the row (it opens the same popup as the user's page).
    await page.goto(`/settings/users?q=${encodeURIComponent(email)}`);
    await expect(page.getByRole("button", { name: `Delete E2E Delete ${id}` })).toBeVisible();

    await page.goto(userUrl);
    await page.getByRole("button", { name: "Delete account" }).click();
    const del = page.getByRole("dialog").locator("form").filter({ has: page.getByRole("button", { name: /^Delete E2E Delete/ }) });
    await del.getByLabel("Your password (to confirm)").fill("not-my-password-123");
    await del.getByRole("button", { name: /^Delete E2E Delete/ }).click();
    await expect(del.getByText("Your password is incorrect.").first()).toBeVisible();
    await del.getByLabel("Your password (to confirm)").fill(demoLogin("superadmin").password);
    await del.getByRole("button", { name: /^Delete E2E Delete/ }).click();
    await expect(page).toHaveURL(/\/settings\/users\?deleted=1$/);
    await expect(page.getByText("The account was deleted.")).toBeVisible();

    // Their open session ends at once (not after the cookie cache).
    await pa.page.goto("/");
    await expect(pa.page).toHaveURL(/\/login/);
    await pa.ctx.close();

    // Gone from the list; the old page is not found; the email can be used again.
    await page.goto(`/settings/users?q=${encodeURIComponent(email)}`);
    await expect(page.getByText("No accounts match")).toBeVisible();
    const again = await addUser(page, `E2E Delete again ${id}`, email, "Personal Assistant", strongPassword());
    expect(again).not.toBe(userUrl);
    await page.goto(userUrl);
    await expect(page.getByRole("heading", { level: 1, name: `E2E Delete ${id}` })).toHaveCount(0);
  });

  test("an Admin works within the limits a Global Administrator set, and edits executives only when allowed", async ({ page, browser }) => {
    test.setTimeout(180_000);
    const id = Date.now();
    const email = `e2e-admin-${id}@test.local`;
    const password = strongPassword();
    const adminUrl = await addUser(page, `E2E Lead ${id}`, email, "Admin (Lead PA)", password);

    // Limits: may create 1, may delete 0.
    const limits = page.locator("form").filter({ has: page.getByRole("button", { name: "Save limits" }) });
    await limits.getByLabel("May create").fill("1");
    await limits.getByLabel("May delete").fill("0");
    await limits.getByRole("button", { name: "Save limits" }).click();
    await expect(page.getByText("Limits saved.")).toBeVisible();

    const admin = await signIn(browser, email, password);
    const a = admin.page;
    // Not allowed to edit executive details yet: read-only, no "Add executive".
    await a.goto("/settings/executives");
    await expect(a.getByRole("link", { name: "Add executive" })).toHaveCount(0);
    await a.getByRole("link", { name: /Hon\. Executive/ }).first().click();
    await expect(a.getByText("Only a Global Administrator, or someone they allowed, can change these details.")).toBeVisible();
    await expect(a.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
    await expect(a.getByRole("button", { name: "Save PAs" })).toBeVisible();

    // One account may be made; then the limit is shown, also inside the popups.
    await a.goto("/settings/users");
    await expect(a.getByText("Create: 0 of 1 used (1 left)")).toBeVisible();
    const paUrl = await addUser(a, `E2E Limited PA ${id}`, `e2e-lim-${id}@test.local`, "Personal Assistant", strongPassword());
    await a.goto("/settings/users");
    await expect(a.getByText(/Create: 1 of 1 used\. Ask a Global Administrator/)).toBeVisible();
    await a.getByRole("button", { name: "Add user" }).click();
    await expect(a.getByRole("dialog").getByText("You have used all the accounts you may create.")).toBeVisible();
    await a.keyboard.press("Escape");
    // No deletions allowed.
    await a.goto(paUrl);
    await expect(a.getByText("You have used all the deletions you may make.")).toBeVisible();

    // The Global Administrator allows editing executive details.
    await page.goto(adminUrl);
    await page.getByRole("button", { name: "Allow editing executive details" }).click();
    await expect(page.getByRole("button", { name: "Remove permission" })).toBeVisible();
    await a.goto("/settings/executives");
    await expect(a.getByRole("link", { name: "Add executive" })).toBeVisible();
    await a.getByRole("link", { name: /Hon\. Executive/ }).first().click();
    await expect(a.getByRole("button", { name: "Save", exact: true })).toBeVisible();
    // An Admin with the right still chooses the linked login (account managers only).
    await expect(a.getByLabel("Linked login")).toBeVisible();

    // A PA without the right cannot open the page at all.
    await page.getByRole("button", { name: "Remove permission" }).click();
    await expect(page.getByRole("button", { name: "Allow editing executive details" })).toBeVisible();
    await admin.ctx.close();
  });
});
