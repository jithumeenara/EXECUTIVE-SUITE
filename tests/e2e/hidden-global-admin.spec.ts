import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, demoLogin, envValue } from "./helpers";
import { en } from "../../src/i18n/dictionaries/en";

// Nobody but the Global Administrator learns that a Global Administrator exists (asked for on
// 17 Dec 2026): no name, row, count, option or word on any page, and what they did carries no name.
// Where the Global Administrator alone may do something, the others read "Contact an admin".

const run = Date.now();
const ist = (offset: number) => new Date(Date.now() + 5.5 * 3600_000 + offset * 86_400_000).toISOString().slice(0, 10);
const DAY = ist(200);
let db: pg.Client;
const ga = { id: "", name: "", email: "" };
const ids: Record<string, string> = {};

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
  await db.connect();
  const g = (await db.query(`SELECT id, name, email FROM "user" WHERE role = 'superadmin' AND "deletedAt" IS NULL`)).rows[0];
  Object.assign(ga, g);
  const pa = (await db.query(`SELECT id FROM "user" WHERE lower(email) = lower($1)`, [demoLogin("pa").email])).rows[0].id;
  ids.exec = (await db.query(`SELECT "executiveId" FROM executive_assignments WHERE "userId" = $1 LIMIT 1`, [pa])).rows[0].executiveId;
  const start = new Date(`${DAY}T10:00:00+05:30`).toISOString();
  const end = new Date(`${DAY}T11:00:00+05:30`).toISOString();
  ids.programme = (
    await db.query(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'CONFIRMED', now()) RETURNING id`, [
      ids.exec,
      `E2E Hidden ${run}`,
      start,
      end,
    ])
  ).rows[0].id;
  await db.query(`INSERT INTO programme_status_events (id, "programmeId", "fromStatus", "toStatus", note, "actorId") VALUES (gen_random_uuid(), $1, 'PLANNED', 'CONFIRMED', 'Confirmed with the organisers', $2)`, [ids.programme, ga.id]);
  await db.query(`INSERT INTO day_confirmations (id, "executiveId", date, fingerprint, "confirmedById") VALUES (gen_random_uuid(), $1, $2, 'e2e-hidden', $3) ON CONFLICT ("executiveId", date) DO UPDATE SET "confirmedById" = $3`, [ids.exec, DAY, ga.id]);
  await db.query(`INSERT INTO audit_logs (id, "actorId", action, "entityType", summary) VALUES (gen_random_uuid(), $1, 'e2e.hidden', 'user', $2)`, [ga.id, `E2E hidden action ${run}`]);
  // Something the Global Administrator holds: a task given to them and an expense they paid (this month).
  ids.task = (await db.query(`INSERT INTO tasks (id, title, "assigneeId", "programmeId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING id`, [`E2E hidden task ${run}`, ga.id, ids.programme])).rows[0].id;
  ids.expense = (
    await db.query(`INSERT INTO expenses (id, "executiveId", "amountPaise", "spentOn", category, description, "spentByUserId", "updatedAt") VALUES (gen_random_uuid(), $1, 1234, $2, 'OTHER', $3, $4, now()) RETURNING id`, [
      ids.exec,
      ist(0),
      `E2E hidden expense ${run}`,
      ga.id,
    ])
  ).rows[0].id;
});

test.afterAll(async () => {
  await db.query(`DELETE FROM expenses WHERE id = $1`, [ids.expense]);
  await db.query(`DELETE FROM tasks WHERE id = $1`, [ids.task]);
  await db.query(`DELETE FROM day_confirmations WHERE "executiveId" = $1 AND date = $2`, [ids.exec, DAY]);
  await db.query(`DELETE FROM programmes WHERE id = $1`, [ids.programme]);
  await db.end();
});

/** Neither the name, the email, the account id nor the role's name is anywhere on the page (also in closed popups and options). */
async function noTrace(page: Page) {
  const html = await page.content();
  // The page's own address is repeated in its routing data: an id typed into the address proves nothing.
  if (!page.url().includes(ga.id)) expect(html).not.toContain(ga.id);
  expect(html).not.toContain(ga.email);
  expect(html.toLowerCase()).not.toContain("global admin");
  expect(html).not.toContain(ga.name);
}

for (const role of ["admin", "pa"] as const) {
  test.describe(`${role}: no trace of the Global Administrator`, () => {
    test.use({ storageState: authFile(role), viewport: { width: 1280, height: 900 } });

    test("programme history and the confirmed day carry no name", async ({ page }) => {
      await page.goto(`/programmes/${ids.programme}`);
      await expect(page.getByRole("heading", { level: 1, name: `E2E Hidden ${run}` })).toBeVisible();
      await noTrace(page);
      await page.goto(`/calendar?view=day&date=${DAY}&exec=${ids.exec}`);
      await expect(page.getByText(`E2E Hidden ${run}`).first()).toBeVisible();
      await noTrace(page);
    });

    test("a task and an expense they hold, and the reports", async ({ page }) => {
      for (const [path, text] of [
        [`/tasks/${ids.task}/edit`, null],
        ["/tasks", `E2E hidden task ${run}`],
        [`/tasks?who=${ga.id}`, null],
        [`/finance/expenses/${ids.expense}/edit`, null],
        [`/finance?exec=${ids.exec}`, `E2E hidden expense ${run}`],
        [`/reports/expenses?exec=${ids.exec}`, null],
      ] as const) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        if (text) await expect(page.getByText(text).first()).toBeVisible();
        await noTrace(page);
      }
      // Filtering by their id is ignored: nobody is chosen, and their id is in no option.
      await page.goto(`/tasks?who=${ga.id}`);
      await expect(page.getByRole("combobox", { name: "Assigned to" })).toHaveValue("");
      expect(await page.locator(`option[value="${ga.id}"]`).count()).toBe(0);
      // The expense report's download names nobody either.
      const file = await page.request.get(`/api/reports/expenses?exec=${ids.exec}&month=${ist(0).slice(0, 7)}&format=csv`);
      expect(file.status()).toBe(200);
      const csv = await file.text();
      expect(csv).not.toContain(ga.name);
    });

    test("people pickers, money and Telegram pages", async ({ page }) => {
      for (const path of ["/tasks/new", `/finance/expenses/new?exec=${ids.exec}`, "/settings/telegram", "/settings", "/settings/security"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        await noTrace(page);
      }
    });
  });
}

test.describe("admin: the account pages", () => {
  test.use({ storageState: authFile("admin"), viewport: { width: 1280, height: 900 } });

  test("Users, Staff and Audit show no row, count, filter or action of the Global Administrator", async ({ page }) => {
    for (const path of ["/settings/users", "/settings/users?role=superadmin", "/settings/staff", "/settings/audit", `/settings/audit?q=${encodeURIComponent(`E2E hidden action ${run}`)}`, "/settings/executives"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await noTrace(page);
    }
    await expect(page.getByText(`E2E hidden action ${run}`)).toHaveCount(0);
  });

  test("the Global Administrator's own page does not exist for them", async ({ page }) => {
    // The answer streams (Cache Components), so a missing page is not told by the status code:
    // it must look exactly like an account that does not exist at all.
    for (const id of ["00000000-0000-4000-8000-000000000000", ga.id]) {
      await page.goto(`/settings/users/${id}`);
      await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toHaveText(en.errors.notFoundTitle);
      await expect(page.getByText("404", { exact: true }).filter({ visible: true })).toBeVisible();
    }
    await noTrace(page);
  });
});

test.describe("the Global Administrator still sees everything", () => {
  test.use({ storageState: authFile("superadmin"), viewport: { width: 1280, height: 900 } });
  test("own row, own actions", async ({ page }) => {
    await page.goto("/settings/users");
    await expect(page.getByText(ga.email).first()).toBeVisible();
    await page.goto(`/settings/audit?q=${encodeURIComponent(`E2E hidden action ${run}`)}`);
    await expect(page.getByText(`E2E hidden action ${run}`).first()).toBeVisible();
    await page.goto(`/programmes/${ids.programme}`);
    await expect(page.getByText(ga.name).first()).toBeVisible();
  });
});
