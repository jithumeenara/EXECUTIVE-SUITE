import { expect, test } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// Settings → Staff and the staff categories in System configuration (Global Administrator).
test.describe("Staff and categories", () => {
  test.use({ storageState: authFile("superadmin"), viewport: { width: 1440, height: 900 } });

  test("a gunman: chosen category asks for the arms licence, never offered as a driver", async ({ page }) => {
    const id = Date.now();
    const name = `E2E Gunman ${id}`;
    const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    try {
      await page.goto("/settings/staff/new");
      // Nothing is chosen at first; saving without a category is refused.
      await expect(page.getByLabel("Driving licence number")).toHaveCount(0);
      await page.getByLabel("Name").fill(name);
      await page.getByRole("button", { name: "Add staff" }).click();
      await expect(page.getByText("Choose a category.").first()).toBeVisible();
      // Driver first: driver fields show; then Gunman: the arms licence instead, the typed number is not carried over.
      await page.locator("label").filter({ hasText: /^Driver$/ }).click();
      await page.getByLabel("Driving licence number").fill("KL01 DRIVING 1");
      await page.locator("label").filter({ hasText: /^Gunman$/ }).click();
      await expect(page.getByLabel("Driving licence number")).toHaveCount(0);
      await expect(page.getByLabel("Arms licence number")).toHaveValue("");
      await expect(page.getByText("Driver type")).toHaveCount(0);
      await page.getByLabel("Name").fill(name);
      await page.getByLabel("Arms licence number").fill("KL/ARMS/2026/77");
      await page.getByLabel("Arms licence valid until").fill("2027-03-31");
      await page.getByRole("button", { name: "Add staff" }).click();
      await expect(page).toHaveURL(/\/settings\/staff$/);

      const office = page.getByRole("region", { name: "Staff", exact: true });
      const row = office.getByRole("listitem").filter({ hasText: name });
      await expect(row.getByText("Gunman", { exact: true })).toBeVisible();
      await expect(row.getByText(/Arms licence ends 31 Mar 2027/)).toBeVisible();
      await expect(page.getByRole("region", { name: "Drivers" }).getByText(name)).toHaveCount(0);
      // The licence number is stored encrypted.
      const stored = await db.query(`SELECT * FROM drivers WHERE name = $1`, [name]);
      expect(JSON.stringify(stored.rows[0])).not.toContain("ARMS/2026/77");

      // Not offered as anyone's driver.
      await page.goto("/travel/fleet/vehicles/new");
      await expect(page.getByLabel("Usual driver").locator("option", { hasText: name })).toHaveCount(0);

      // A category with people in it cannot be removed.
      await page.goto("/settings/system");
      const cats = page.locator("#section-staff-categories");
      const gunman = cats.getByRole("listitem").filter({ hasText: /^Gunman/ });
      await expect(gunman.getByRole("button", { name: "Remove Gunman" })).toHaveCount(0);

      // Leaving: untick Active, and they leave the list (history stays).
      await page.goto("/settings/staff");
      await page.getByRole("link", { name, exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
      await expect(page.getByLabel("Arms licence number")).toHaveValue("KL/ARMS/2026/77");
      await page.getByLabel("Active").uncheck();
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page).toHaveURL(/\/settings\/staff$/);
      // (The page just left may stay in the document, hidden: count only what is shown.)
      await expect(page.getByText(name).filter({ visible: true })).toHaveCount(0);
      await page.getByRole("link", { name: /^Former staff/ }).click();
      await expect(page.getByRole("region", { name: "Former staff" }).getByText(name)).toBeVisible();
      const audit = await db.query(`SELECT summary FROM audit_logs WHERE action = 'driver.update' AND summary LIKE $1 ORDER BY "createdAt" DESC LIMIT 1`, [`%${name}%`]);
      expect(audit.rows[0].summary).toContain("made inactive");
    } finally {
      await db.query(`DELETE FROM drivers WHERE name = $1`, [name]);
      await db.end();
    }
  });

  test("the Global Administrator adds, renames and removes a category", async ({ page }) => {
    const id = Date.now();
    const name = `E2E Cook ${id}`;
    const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    try {
      await page.goto("/settings/system");
      const cats = page.locator("#section-staff-categories");
      await cats.getByRole("button", { name: "Add category" }).click();
      const dialog = page.getByRole("dialog", { name: "Add a staff category" });
      await dialog.getByLabel("Name *", { exact: true }).fill("gunman");
      await dialog.getByRole("button", { name: "Add category" }).click();
      await expect(dialog.getByText("There is already a category with this name.").first()).toBeVisible();
      await dialog.getByLabel("Name *", { exact: true }).fill(name);
      await dialog.getByLabel("Name in Malayalam").fill("പാചകക്കാരൻ");
      await dialog.getByLabel("Licence", { exact: true }).fill("Food licence");
      await dialog.getByLabel("Drives the executive's car").check();
      await dialog.getByRole("button", { name: "Add category" }).click();
      // Saved: the popup closes and the list shows the new category.
      await expect(dialog).toBeHidden();
      const row = page.locator("#section-staff-categories").getByRole("listitem").filter({ hasText: name });
      await expect(row.getByText("Food licence · Drives · 0 people")).toBeVisible();

      // Someone in it is a driver with a licence; the Global Admin then turns "drives" and the licence off.
      const cat = await db.query(`SELECT id FROM staff_categories WHERE name = $1`, [name]);
      await db.query(`INSERT INTO drivers (id, name, "categoryId", "isDriver", "licenceExpiry", "updatedAt") VALUES (gen_random_uuid(), $1, $2, true, '2027-05-01', now())`, [`${name} person`, cat.rows[0].id]);
      await page.reload();
      await row.getByRole("button", { name: `Edit ${name}` }).click();
      const edit = page.getByRole("dialog", { name: `Edit ${name}` });
      await edit.getByLabel("Licence", { exact: true }).fill("");
      await edit.getByLabel("Drives the executive's car").uncheck();
      await edit.getByRole("button", { name: "Save" }).click();
      await expect(edit).toBeHidden();
      const person = await db.query(`SELECT "isDriver", "licenceExpiry" FROM drivers WHERE name = $1`, [`${name} person`]);
      expect(person.rows[0]).toEqual({ isDriver: false, licenceExpiry: null });
      const changed = await db.query(`SELECT summary FROM audit_logs WHERE action = 'staff.category' ORDER BY "createdAt" DESC LIMIT 1`);
      expect(changed.rows[0].summary).toContain("licence details of 1 person removed");
      await db.query(`DELETE FROM drivers WHERE name = $1`, [`${name} person`]);
      await page.reload();
      await expect(row.getByText("No licence · 0 people")).toBeVisible();

      // It is offered when adding staff, in Malayalam too.
      await page.context().addCookies([{ name: "es-lang", value: "ml", domain: "localhost", path: "/" }]);
      await page.goto("/settings/staff/new");
      await expect(page.locator("label").filter({ hasText: "പാചകക്കാരൻ" })).toBeVisible();
      await page.context().clearCookies({ name: "es-lang" });

      await page.goto("/settings/system");
      // Remove asks first.
      page.once("dialog", (d) => d.accept());
      await page.locator("#section-staff-categories").getByRole("listitem").filter({ hasText: name }).getByRole("button", { name: `Remove ${name}` }).click();
      await expect(page.locator("#section-staff-categories").getByText(name)).toHaveCount(0);
      const audit = await db.query(`SELECT summary FROM audit_logs WHERE action = 'staff.category' ORDER BY "createdAt" DESC LIMIT 1`);
      expect(audit.rows[0].summary).toBe(`Removed staff category ${name}`);
    } finally {
      await db.query(`DELETE FROM drivers WHERE name = $1`, [`${name} person`]);
      await db.query(`DELETE FROM staff_categories WHERE name = $1`, [name]);
      await db.end();
    }
  });

  test("an administrator gives an office account a category", async ({ page }) => {
    const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    const pa = (await db.query(`SELECT id FROM "user" WHERE email = 'pa@demo.local'`)).rows[0].id as string;
    try {
      await page.goto("/settings/users");
      await page.getByRole("button", { name: "Edit Anu (PA)" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Category").selectOption({ label: "Office assistant" });
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog.getByText("Saved.")).toBeVisible();
      await page.goto("/settings/staff");
      const row = page.getByRole("region", { name: "Staff", exact: true }).getByRole("listitem").filter({ hasText: "Anu (PA)" });
      await expect(row.getByText("Office assistant", { exact: true })).toBeVisible();
    } finally {
      await db.query(`UPDATE staff_profiles SET "categoryId" = NULL WHERE "userId" = $1`, [pa]);
      await db.end();
    }
  });
});
