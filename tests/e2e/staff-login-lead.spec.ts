import { expect, test } from "@playwright/test";
import pg from "pg";
import { authFile, envValue, strongPassword } from "./helpers";

// 17 Dec 2026: the Admin (Lead PA) gives staff logins and sets what they may do (Limited, Works as PA).
// Making a login work as an Admin, and changing a login that works as an Admin, stay closed to them.

const run = Date.now();
const EXEC = `E2E Lead Exec ${run}`;
const PERSON = `E2E Lead Clerk ${run}`;
const LOGIN = `e2e-lead-${run}`;
let db: pg.Client;
const ids: Record<string, string> = {};
const login = async () => (await db.query(`SELECT u.id, u.role FROM "user" u JOIN drivers d ON d."userId" = u.id WHERE d.id = $1`, [ids.person])).rows[0] as { id: string; role: string } | undefined;

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
  await db.connect();
  ids.exec = (await db.query(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING id`, [EXEC])).rows[0].id;
  const category = (await db.query(`SELECT id FROM staff_categories WHERE drives = false ORDER BY name LIMIT 1`)).rows[0]?.id ?? null;
  ids.person = (await db.query(`INSERT INTO drivers (id, name, "categoryId", "isDriver", "updatedAt") VALUES (gen_random_uuid(), $1, $2, false, now()) RETURNING id`, [PERSON, category])).rows[0].id;
});

test.afterAll(async () => {
  await db.query(`DELETE FROM executive_assignments WHERE "executiveId" = $1`, [ids.exec]);
  await db.query(`DELETE FROM drivers WHERE id = $1`, [ids.person]);
  await db.query(`DELETE FROM executives WHERE id = $1`, [ids.exec]);
  await db.end();
});

test.describe.serial("The Admin (Lead PA) and staff logins", () => {
  test.use({ storageState: authFile("admin"), viewport: { width: 390, height: 844 } });

  test("gives a login; Works as Admin is not offered", async ({ page }) => {
    await page.goto(`/settings/staff/${ids.person}`);
    await expect(page.getByRole("heading", { level: 1, name: PERSON })).toBeVisible();
    await page.getByRole("button", { name: "Give a login" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("radio", { name: /Works as PA/ })).toBeVisible();
    await expect(dialog.getByRole("radio", { name: /Works as Admin/ })).toHaveCount(0);
    await dialog.getByRole("radio", { name: /Limited/ }).check();
    await dialog.getByLabel("User name or email").fill(LOGIN);
    await dialog.getByLabel("First password").fill(strongPassword());
    await dialog.getByLabel(EXEC).check();
    await dialog.getByRole("button", { name: "Give login" }).click();
    await expect(page.getByText(`Signs in as ${LOGIN}`)).toBeVisible();
    expect((await login())?.role).toBe("staff");
  });

  test("changes it to Works as PA, and the executive's PAs with it", async ({ page }) => {
    await page.goto(`/settings/staff/${ids.person}`);
    await page.getByRole("radio", { name: /Works as PA/ }).check();
    await page.getByLabel(EXEC).check();
    await page.getByRole("button", { name: "Save access" }).click();
    await expect(page.getByText("Saved.").first()).toBeVisible();
    const account = await login();
    expect(account?.role).toBe("pa");
    const pas = await db.query(`SELECT role::text FROM executive_assignments WHERE "executiveId" = $1 AND "userId" = $2`, [ids.exec, account!.id]);
    expect(pas.rows).toEqual([{ role: "BACKUP" }]);

    // On the executive's page the Admin may now take that PA off again.
    await page.goto(`/settings/executives/${ids.exec}/edit`);
    await page.getByRole("checkbox", { name: new RegExp(PERSON) }).uncheck();
    await page.getByRole("button", { name: "Save PAs" }).click();
    await expect.poll(async () => (await db.query(`SELECT count(*)::int AS n FROM executive_assignments WHERE "executiveId" = $1`, [ids.exec])).rows[0].n).toBe(0);
  });

  test("cannot change a login that works as an Admin", async ({ page }) => {
    const account = await login();
    await db.query(`UPDATE "user" SET role = 'admin' WHERE id = $1`, [account!.id]);
    try {
      await page.goto(`/settings/staff/${ids.person}`);
      await expect(page.getByText(`Signs in as ${LOGIN}`)).toBeVisible();
      await expect(page.getByRole("button", { name: "Save access" })).toHaveCount(0);
    } finally {
      await db.query(`UPDATE "user" SET role = 'staff' WHERE id = $1`, [account!.id]);
    }
  });
});
