import { expect, test } from "@playwright/test";
import pg from "pg";
import { authFile, demoLogin, envValue } from "./helpers";

// 17 Dec 2026: a notice that was opened or marked as read leaves the list; it can still be found
// under "Earlier" for 30 days, so the list never piles up.

const run = Date.now();
const OPENED = `E2E open me ${run}`;
const MARKED = `E2E mark me ${run}`;
const OLD = `E2E old read ${run}`;
let db: pg.Client;
const ids: string[] = [];

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
  await db.connect();
  const user = (await db.query(`SELECT id FROM "user" WHERE email = $1`, [demoLogin("pa").email])).rows[0].id;
  const add = async (title: string, href: string | null, readDaysAgo: number | null) =>
    ids.push(
      (
        await db.query(
          `INSERT INTO notifications (id, "userId", kind, title, body, href, "readAt", "telegramSentAt", "pushSentAt") VALUES (gen_random_uuid(), $1, 'e2e.test', $2, 'E2E body', $3, $4, now(), now()) RETURNING id`,
          [user, title, href, readDaysAgo === null ? null : new Date(Date.now() - readDaysAgo * 86_400_000)],
        )
      ).rows[0].id,
    );
  await add(OPENED, "/tasks", null);
  await add(MARKED, null, null);
  await add(OLD, null, 40);
});

test.afterAll(async () => {
  await db.query(`DELETE FROM notifications WHERE id = ANY($1::uuid[])`, [ids]);
  await db.end();
});

test.describe("Notifications that were read", () => {
  test.use({ storageState: authFile("pa"), viewport: { width: 390, height: 844 } });

  test("leave the list when opened or marked, and stay under Earlier", async ({ page }) => {
    await page.goto("/notifications");
    const list = page.getByRole("main");
    await expect(list.getByText(OPENED)).toBeVisible();
    await expect(list.getByText(MARKED)).toBeVisible();
    await expect(list.getByText(OLD)).toHaveCount(0);

    // Open: goes to the page and counts as read.
    await list.getByRole("listitem").filter({ hasText: OPENED }).getByRole("button", { name: "Open" }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await page.goto("/notifications");
    await expect(list.getByText(OPENED)).toHaveCount(0);

    // Mark as read: gone from the list at once.
    await list.getByRole("listitem").filter({ hasText: MARKED }).getByRole("button", { name: "Mark as read" }).click();
    await expect(list.getByText(MARKED)).toHaveCount(0);

    // Earlier: both, but not what was read more than 30 days ago.
    await page.getByRole("link", { name: "Earlier" }).click();
    await expect(page).toHaveURL(/show=read/);
    await expect(list.getByText(OPENED)).toBeVisible();
    await expect(list.getByText(MARKED)).toBeVisible();
    await expect(list.getByText(OLD)).toHaveCount(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM notifications WHERE id = ANY($1::uuid[]) AND "readAt" IS NULL`, [ids])).rows[0].n).toBe(0);
  });
});
