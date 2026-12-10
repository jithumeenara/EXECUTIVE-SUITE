import { expect, test, type Page } from "@playwright/test";
import { authFile, freshIp, strongPassword } from "./helpers";

// PA assignment decides what a PA can see. An unassigned PA must not reach another
// executive's programmes through pages, direct links or the CSV endpoint.

const BASE = "http://localhost:3000";

async function setBackup(admin: Page, paLabel: string, on: boolean) {
  await admin.goto("/settings/executives");
  await admin.getByRole("link", { name: /Hon\. Executive \(demo\)/ }).first().click();
  const box = admin.getByRole("checkbox", { name: new RegExp(paLabel) });
  if (on) await box.check();
  else await box.uncheck();
  await admin.getByRole("button", { name: "Save PAs" }).click();
  await expect(admin.getByText("PAs saved.")).toBeVisible();
}

test.describe("PA assignment", () => {
  test.use({ storageState: authFile("superadmin") });

  test("a PA sees only the executives assigned to them", async ({ page, browser }) => {
    test.setTimeout(180_000);
    const id = Date.now();
    const name = `E2E Unassigned PA ${id}`;
    const email = `e2e-pa-${id}@test.local`;
    const password = strongPassword();

    // A programme of the demo executive, and its id.
    await page.goto("/programmes?view=all&q=Coastal");
    await page.getByRole("link", { name: /Coastal safety review/ }).first().click();
    await expect(page).toHaveURL(/\/programmes\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: "Coastal safety review" })).toBeVisible();
    const programmeUrl = new URL(page.url()).pathname;
    await page.goto("/reports");
    const csvHref = await page.getByRole("link", { name: "Programmes CSV" }).getAttribute("href");

    // New PA account.
    await page.goto("/settings/users");
    const create = page.locator("form").filter({ has: page.getByRole("button", { name: "Create account", exact: true }) });
    await create.getByLabel("Full name").fill(name);
    await create.getByLabel("Email").fill(email);
    await create.getByLabel("Role").selectOption({ label: "Personal Assistant" });
    await create.getByLabel("Temporary password").fill(password);
    await create.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/users\/[^/]+$/);

    const ctx = await browser.newContext({ baseURL: BASE, extraHTTPHeaders: freshIp() });
    const pa = await ctx.newPage();
    await pa.goto("/login");
    await pa.getByLabel("Email").fill(email);
    await pa.getByLabel("Password", { exact: true }).fill(password);
    await pa.getByRole("button", { name: "Sign in" }).click();
    await expect(pa.getByText("No executive is assigned to you yet")).toBeVisible();

    // Not assigned: no programmes, no direct access, no CSV.
    await pa.goto("/programmes?view=all");
    await expect(pa.getByText("Coastal safety review")).toHaveCount(0);
    await pa.goto(programmeUrl);
    await expect(pa.getByRole("heading", { level: 1, name: "Coastal safety review" })).toHaveCount(0);
    expect((await pa.request.get(csvHref!, { maxRedirects: 0 })).status()).toBe(403);
    await pa.goto("/settings/executives");
    await expect(pa).not.toHaveURL(/\/settings\/executives/);

    // Assigned as backup: the schedule appears.
    await setBackup(page, name, true);
    try {
      await pa.goto("/");
      await expect(pa.getByText("Coastal safety review").first()).toBeVisible();
      await pa.goto(programmeUrl);
      await expect(pa.getByRole("heading", { level: 1, name: "Coastal safety review" })).toBeVisible();
      await expect(pa.getByText(new RegExp(`${name}`)).first()).toBeVisible(); // listed under PAs
    } finally {
      await setBackup(page, name, false);
    }
    // Removed again: access is gone at once.
    await pa.goto(programmeUrl);
    await expect(pa.getByRole("heading", { level: 1, name: "Coastal safety review" })).toHaveCount(0);
    await ctx.close();

    // Clean up: block the test account.
    await page.goto("/settings/users");
    await page.getByRole("link", { name: new RegExp(name) }).click();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Block account", exact: true }).click();
    await expect(page.getByRole("button", { name: "Unblock account", exact: true })).toBeVisible();
  });

  test("the executive sees their PA", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, storageState: authFile("executive") });
    const ex = await ctx.newPage();
    await ex.goto("/");
    const card = ex.locator("section").filter({ has: ex.getByRole("heading", { name: "Your PA" }) });
    await expect(card.getByText("Anu (PA)")).toBeVisible();
    await expect(card.getByText("Primary PA")).toBeVisible();
    await ctx.close();
  });
});
