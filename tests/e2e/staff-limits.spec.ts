import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, envValue, freshIp, strongPassword } from "./helpers";

// Limits around a staff login that a button alone does not show: who may widen it, whose name the
// audit log carries, and taps that arrive twice, late or from the wrong driver.

const run = Date.now();
const LOGIN = `e2e-limits-${run}`;
const DRIVER = `E2E Limits ${run}`;
const password = strongPassword();
const minutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

let db: pg.Client;
const ids: Record<string, string> = {};
const insert = async (sql: string, values: unknown[]) => (await db.query(`${sql} RETURNING id`, values)).rows[0].id as string;
const executive = (name: string) => insert(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [name]);

/** A trip now, with one leg per driver given (null: somebody else drives). */
async function trip(destination: string, drivers: (string | null)[]) {
  const id = await insert(`INSERT INTO journeys (id, "executiveId", origin, destination, "plannedDeparture", "plannedArrival", "updatedAt") VALUES (gen_random_uuid(), $1, 'Office', $2, $3, $4, now())`, [ids.a, destination, minutes(-5), minutes(50)]);
  for (const [i, driverId] of drivers.entries()) {
    await db.query(
      `INSERT INTO journey_segments (id, "journeyId", position, mode, "fromPlace", "toPlace", "departAt", "arriveAt", "driverId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'ROAD_OWN_CAR', 'A', 'B', $3, $4, $5, now())`,
      [id, i + 1, minutes(-5 + i * 25), minutes(15 + i * 25), driverId],
    );
  }
  return id;
}
const journey = async (id: string) => (await db.query(`SELECT status, "actualDeparture"::text AS d, "actualArrival"::text AS a FROM journeys WHERE id = $1`, [id])).rows[0];

async function signIn(page: Page) {
  await page.setExtraHTTPHeaders(freshIp());
  await page.goto("/login");
  await page.getByLabel("Email or user name").fill(LOGIN);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Good (morning|afternoon|evening)/ })).toBeVisible();
}

test.describe.serial("Limits of a staff login", () => {
  test.beforeAll(async ({ browser }) => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    ids.a = await executive(`E2E Limits A ${run}`);
    ids.b = await executive(`E2E Limits B ${run}`);
    const category = (await db.query(`SELECT id FROM staff_categories WHERE name = 'Driver'`)).rows[0].id;
    ids.driver = await insert(`INSERT INTO drivers (id, name, "categoryId", "isDriver", "updatedAt") VALUES (gen_random_uuid(), $1, $2, true, now())`, [DRIVER, category]);

    const admin = await browser.newContext({ storageState: authFile("superadmin") });
    const page = await admin.newPage();
    await page.goto(`/settings/staff/${ids.driver}`);
    await page.getByRole("button", { name: "Give a login" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("User name or email").fill(LOGIN);
    await dialog.getByLabel("First password").fill(password);
    await dialog.getByLabel(`E2E Limits A ${run}`).check();
    await dialog.getByRole("button", { name: "Give login" }).click();
    await expect(page.getByText(`Signs in as ${LOGIN}`)).toBeVisible();
    await admin.close();
    ids.user = (await db.query(`SELECT "userId" AS id FROM drivers WHERE id = $1`, [ids.driver])).rows[0].id;
  });

  test.afterAll(async () => {
    for (const e of [ids.a, ids.b].filter(Boolean)) {
      await db.query(`DELETE FROM journeys WHERE "executiveId" = $1`, [e]);
      await db.query(`DELETE FROM programmes WHERE "executiveId" = $1`, [e]);
      await db.query(`DELETE FROM executive_assignments WHERE "executiveId" = $1`, [e]);
    }
    await db.query(`DELETE FROM drivers WHERE id = $1`, [ids.driver]);
    if (ids.user) await db.query(`DELETE FROM "user" WHERE id = $1`, [ids.user]);
    await db.query(`DELETE FROM executives WHERE id = ANY($1::uuid[])`, [[ids.a, ids.b].filter(Boolean)]);
    await db.end();
  });

  test("marks only the end of the trip they drive", async ({ page }) => {
    const first = await trip(`First leg ${run}`, [ids.driver, null]);
    const last = await trip(`Last leg ${run}`, [null, ids.driver]);
    await signIn(page);
    await page.goto(`/travel/${first}`);
    await page.getByRole("button", { name: "Departed now" }).click();
    await expect(page.getByText("On the way").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Arrived now" })).toHaveCount(0);
    expect((await journey(first)).status).toBe("IN_PROGRESS");

    await page.goto(`/travel/${last}`);
    await expect(page.getByRole("heading", { level: 1, name: new RegExp(`Last leg ${run}`) })).toBeVisible();
    await expect(page.getByRole("button", { name: "Departed now" })).toHaveCount(0);
    await db.query(`UPDATE journeys SET status = 'IN_PROGRESS', "actualDeparture" = $2 WHERE id = $1`, [last, minutes(-4)]);
    await page.reload();
    await page.getByRole("button", { name: "Arrived now" }).click();
    await expect.poll(async () => (await journey(last)).status).toBe("COMPLETED");
  });

  test("the driver marks the own trip to a private programme they were not given, on the web as on Telegram", async ({ page }) => {
    const secret = await insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, privacy, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'CONFIRMED', 'HIDDEN', now())`, [ids.a, `E2E Limits secret ${run}`, minutes(60), minutes(120)]);
    const own = await trip(`Private drive ${run}`, [ids.driver]);
    await db.query(`UPDATE journeys SET "toProgrammeId" = $2 WHERE id = $1`, [own, secret]);
    await signIn(page);
    await page.goto(`/travel/${own}`);
    await page.getByRole("button", { name: "Departed now" }).click();
    await expect.poll(async () => (await journey(own)).status).toBe("IN_PROGRESS");
    expect(await page.content()).not.toContain(`E2E Limits secret ${run}`);
  });

  test("an old page does not replace a time that is already recorded", async ({ page }) => {
    const id = await trip(`Old page ${run}`, [ids.driver]);
    await signIn(page);
    await page.goto(`/travel/${id}`);
    const button = page.getByRole("button", { name: "Departed now" });
    await expect(button).toBeVisible();
    // Meanwhile the office records the departure.
    await db.query(`UPDATE journeys SET status = 'IN_PROGRESS', "actualDeparture" = $2 WHERE id = $1`, [id, minutes(-20)]);
    const before = (await journey(id)).d;
    await button.click();
    await expect(page.getByRole("main").getByRole("alert").first()).toBeVisible();
    expect((await journey(id)).d).toBe(before);
  });

  test("cannot change their own name behind the office's back", async ({ page }) => {
    await signIn(page);
    const res = await page.request.post("/api/auth/update-user", { data: { name: "Somebody Else" }, headers: { origin: process.env.E2E_BASE_URL! } });
    expect(res.ok()).toBe(false);
    expect((await db.query(`SELECT name FROM "user" WHERE id = $1`, [ids.user])).rows[0].name).toBe(DRIVER);
  });

  // Since 17 Dec 2026 the Lead PA decides staff logins too, so the executive's PA list may change them.
  test("a Lead PA can give a staff login that works as a PA another executive, and take it away", async ({ browser }) => {
    // As "Works as PA" for executive A (what the staff login form saves).
    await db.query(`UPDATE "user" SET role = 'pa' WHERE id = $1`, [ids.user]);
    await db.query(`INSERT INTO executive_assignments (id, "executiveId", "userId", role) VALUES (gen_random_uuid(), $1, $2, 'BACKUP')`, [ids.a, ids.user]);
    const assigned = async () => (await db.query(`SELECT "executiveId" AS e, role::text FROM executive_assignments WHERE "userId" = $1`, [ids.user])).rows;

    const lead = await browser.newContext({ storageState: authFile("admin") });
    const page = await lead.newPage();
    await page.goto(`/settings/executives/${ids.b}/edit`);
    await page.getByRole("checkbox", { name: new RegExp(DRIVER) }).check();
    await page.getByRole("button", { name: "Save PAs" }).click();
    await expect(page.getByText("PAs saved.")).toBeVisible();
    expect(await assigned()).toEqual(expect.arrayContaining([{ e: ids.a, role: "BACKUP" }, { e: ids.b, role: "BACKUP" }]));
    expect(await assigned()).toHaveLength(2);

    // And take it away again.
    await page.goto(`/settings/executives/${ids.b}/edit`);
    await page.getByRole("checkbox", { name: new RegExp(DRIVER) }).uncheck();
    await page.getByRole("button", { name: "Save PAs" }).click();
    await expect(page.getByText("PAs saved.")).toBeVisible();
    expect(await assigned()).toEqual([{ e: ids.a, role: "BACKUP" }]);
    await lead.close();
  });

  test("a Lead PA can still save PAs when a blocked staff login is among them", async ({ browser }) => {
    await db.query(`UPDATE "user" SET banned = true WHERE id = $1`, [ids.user]);
    const lead = await browser.newContext({ storageState: authFile("admin") });
    const page = await lead.newPage();
    await page.goto(`/settings/executives/${ids.a}/edit`);
    await page.getByRole("button", { name: "Save PAs" }).click();
    await expect(page.getByText("PAs saved.")).toBeVisible();
    await lead.close();
    await db.query(`UPDATE "user" SET banned = false WHERE id = $1`, [ids.user]);
  });

  test("wrong passwords sent at the same moment are all counted", async ({ page }) => {
    await db.query(`UPDATE "user" SET "failedSignIns" = 0, "lockedUntil" = NULL WHERE id = $1`, [ids.user]);
    const wrong = () => page.request.post("/api/auth/sign-in/email", { data: { email: `${LOGIN}@staff.invalid`, password: "wrong password here" }, headers: { origin: process.env.E2E_BASE_URL!, ...freshIp() } });
    await Promise.all([1, 2, 3, 4, 5].map(wrong));
    expect((await wrong()).status()).toBe(423);
    const locks = await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE "entityId" = $1 AND action = 'user.lockout'`, [ids.user]);
    expect(locks.rows[0].n).toBe(1);
    await db.query(`UPDATE "user" SET "failedSignIns" = 0, "lockedUntil" = NULL WHERE id = $1`, [ids.user]);
  });

  test("wrong passwords get the same answer whether the user name exists or not", async ({ page }) => {
    const answers = async (email: string) => {
      const out: string[] = [];
      for (let i = 0; i < 6; i++) {
        const res = await page.request.post("/api/auth/sign-in/email", { data: { email, password: "wrong password here" }, headers: { origin: process.env.E2E_BASE_URL!, ...freshIp() } });
        out.push(`${res.status()} ${((await res.json()) as { message?: string }).message?.replace(/\d{1,2}:\d{2}( [ap]m)?/i, "<time>")}`);
      }
      return out;
    };
    const real = await answers(`${LOGIN}@staff.invalid`);
    const unknown = await answers(`e2e-nobody-${run}@staff.invalid`);
    expect(new Set(real).size).toBeGreaterThan(1); // the lock really came
    expect(unknown).toEqual(real);
  });

  test("+15 min counts once for a double tap", async ({ browser }) => {
    const id = await insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'ONGOING', now())`, [ids.a, `Double tap ${run}`, minutes(-60), minutes(20)]);
    const office = await browser.newContext({ storageState: authFile("superadmin") });
    const page = await office.newPage();
    await page.goto(`/programmes/${id}`);
    const button = page.getByRole("button", { name: /^\+15/ }).first();
    await expect(button).toBeEnabled();
    const over = async () => (await db.query(`SELECT extract(epoch FROM "expectedEnd" - "officialEnd") / 60 AS m FROM programmes WHERE id = $1`, [id])).rows[0].m;
    await button.evaluate((b: HTMLButtonElement) => (b.click(), b.click()));
    await expect.poll(async () => Number(await over())).toBe(15);
    await expect(page.getByText(/Expected to end at/)).toBeVisible();
    await page.waitForTimeout(1500);
    expect(Number(await over())).toBe(15);
    await office.close();
  });
});
