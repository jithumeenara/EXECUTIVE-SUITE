import { expect, test } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// One Staff list: office staff with or without a login, drivers (personal and relief).
test.describe("Staff without a login", () => {
  test.use({ storageState: authFile("admin"), viewport: { width: 1440, height: 900 } });

  test("other staff need a designation, sit with office staff, never in driver lists", async ({ page }) => {
    const id = Date.now();
    const name = `E2E Gunman ${id}`;
    const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    try {
      await page.goto("/staff/new");
      await page.getByLabel("Name").fill(name);
      await page.getByText("Other work", { exact: true }).click();
      // Driver details are only for drivers.
      await expect(page.getByLabel("Driving licence number")).toHaveCount(0);
      await page.getByRole("button", { name: "Add staff" }).click();
      await expect(page.getByText("Enter a designation, e.g. Gunman.")).toBeVisible();
      await expect(page.getByLabel("Name")).toHaveValue(name);
      await page.getByLabel("Designation").fill("Gunman");
      await page.getByRole("button", { name: "Add staff" }).click();
      await expect(page).toHaveURL(/\/staff$/);

      const office = page.getByRole("region", { name: "Office staff" });
      const row = office.getByRole("listitem").filter({ hasText: name });
      await expect(row.getByText("Gunman", { exact: true })).toBeVisible();
      await expect(page.getByRole("region", { name: "Drivers" }).getByText(name)).toHaveCount(0);

      // Not offered as anyone's driver.
      await page.goto("/travel/fleet/vehicles/new");
      await expect(page.getByLabel("Usual driver").locator("option", { hasText: name })).toHaveCount(0);
      await page.goto("/travel/fleet");
      await expect(page.getByText(name).filter({ visible: true })).toHaveCount(0);

      // Leaving: untick Active, and they leave the list (history stays).
      await page.goto("/staff");
      await page.getByRole("link", { name, exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
      await page.getByLabel("Active").uncheck();
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page).toHaveURL(/\/staff$/);
      // (The page just left may stay in the document, hidden: count only what is shown.)
      await expect(page.getByText(name).filter({ visible: true })).toHaveCount(0);
      const audit = await db.query(`SELECT summary FROM audit_logs WHERE action = 'driver.update' AND summary LIKE $1 ORDER BY "createdAt" DESC LIMIT 1`, [`%${name}%`]);
      expect(audit.rows[0].summary).toContain("made inactive");
    } finally {
      await db.query(`DELETE FROM drivers WHERE name = $1`, [name]);
      await db.end();
    }
  });

  test("an administrator gives an office account a designation", async ({ page }) => {
    const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    const pa = (await db.query(`SELECT id FROM "user" WHERE name = 'Anu (PA)' LIMIT 1`)).rows[0].id as string;
    try {
      await page.goto("/settings/users");
      await page.getByRole("button", { name: "Edit Anu (PA)" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Designation").fill("Private Secretary");
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog.getByText("Saved.")).toBeVisible();
      await page.goto("/staff");
      const row = page.getByRole("region", { name: "Office staff" }).getByRole("listitem").filter({ hasText: "Anu (PA)" });
      await expect(row.getByText("Private Secretary", { exact: true })).toBeVisible();
    } finally {
      await db.query(`UPDATE staff_profiles SET designation = NULL WHERE "userId" = $1`, [pa]);
      await db.end();
    }
  });
});
