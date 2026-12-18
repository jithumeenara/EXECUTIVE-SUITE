import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// A wedding, birthday or function the executive did not attend becomes one task for the Primary PA.
const run = Date.now();
const ist = (s: string) => new Date(`${s}+05:30`);
const dayKey = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const now = new Date();
const yesterday = dayKey(new Date(now.getTime() - 24 * 3600_000));
const tomorrow = dayKey(new Date(now.getTime() + 24 * 3600_000));
let db: pg.Client;
let exec: string;
let pa: string;
const made: Record<string, string> = {};
const insert = async (sql: string, values: unknown[]) => (await db.query(`${sql} RETURNING id`, values)).rows[0].id as string;
const programme = (key: string, kind: string, status: string, day: string) =>
  insert(`INSERT INTO programmes (id, "executiveId", title, kind, status, "officialStart", "officialEnd", "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3::"ProgrammeKind", $4::"ProgrammeStatus", $5, $6, now())`, [
    exec,
    `E2E ${key} ${run}`,
    kind,
    status,
    ist(`${day}T11:00`),
    ist(`${day}T12:00`),
  ]).then((id) => (made[key] = id));
const job = () =>
  JSON.parse(
    execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "--conditions=react-server", "tests/e2e/missed-run.ts", new Date().toISOString()], { encoding: "utf8", env: { ...process.env, DATABASE_URL: envValue("DATABASE_URL") } })
      .split("\n")
      .find((l) => l.startsWith("RESULT "))!
      .slice(7),
  ) as { made: number };
const tasks = async () =>
  (await db.query(`SELECT t.title, t."assigneeId", t."programmeId", t.status, to_char((t."dueAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS due FROM tasks t WHERE t."programmeId" = ANY($1::uuid[]) ORDER BY t.title`, [Object.values(made)])).rows as {
    title: string;
    assigneeId: string;
    programmeId: string;
    status: string;
    due: string;
  }[];

test.describe("a missed wedding or function", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ storageState: authFile("admin") });

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    exec = await insert(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [`E2E Missed ${run}`]);
    pa = (await db.query(`INSERT INTO "user" (id, name, email, "emailVerified", role, locale, "createdAt", "updatedAt") VALUES ($1, $2, $3, true, 'pa', 'ml', now(), now()) RETURNING id`, [`e2e-missed-${run}`, `E2E Missed PA ${run}`, `e2e-missed-${run}@example.test`])).rows[0].id;
    await db.query(`INSERT INTO executive_assignments (id, "executiveId", "userId", role) VALUES (gen_random_uuid(), $1, $2, 'PRIMARY')`, [exec, pa]);
    await programme("wedding cancelled", "WEDDING", "CANCELLED", "2027-02-10");
    await programme("birthday not marked", "BIRTHDAY", "PLANNED", yesterday);
    await programme("function attended", "FUNCTION", "COMPLETED", yesterday);
    await programme("function under way", "FUNCTION", "ONGOING", yesterday);
    await programme("official cancelled", "OFFICIAL", "CANCELLED", yesterday);
    await programme("wedding tomorrow", "WEDDING", "PLANNED", tomorrow);
    await programme("draft wedding", "WEDDING", "DRAFT", yesterday);
  });
  test.afterAll(async () => {
    const ids = Object.values(made);
    await db.query(`DELETE FROM reminder_log WHERE key = ANY($1::text[])`, [ids.map((id) => `missed-function:${id}`)]);
    await db.query(`DELETE FROM tasks WHERE "programmeId" = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM notifications WHERE "userId" = $1`, [pa]);
    await db.query(`DELETE FROM programme_status_events WHERE "programmeId" = ANY($1::uuid[])`, [ids]);
    await db.query(`DELETE FROM programmes WHERE "executiveId" = $1`, [exec]);
    await db.query(`DELETE FROM executive_assignments WHERE "executiveId" = $1`, [exec]);
    await db.query(`DELETE FROM "user" WHERE id = $1`, [pa]);
    await db.query(`DELETE FROM executives WHERE id = $1`, [exec]);
    await db.end();
  });

  test("the Add popup takes Wedding from the title; a pick stays when the title changes", async ({ page }) => {
    await page.goto(`/calendar?view=day&date=${tomorrow}&exec=${exec}`);
    await page.getByRole("button", { name: "Add programme" }).click();
    const popup = page.getByRole("dialog", { name: "Add to the schedule" });
    const kind = popup.getByRole("group", { name: "Kind" });
    await expect(kind.getByLabel("Official")).toBeChecked();
    await popup.getByLabel(/^Programme/).fill(`Wedding of Anu ${run}`);
    await expect(kind.getByLabel("Wedding")).toBeChecked();
    await expect(popup.getByText("the Primary PA gets a task to send wishes")).toBeVisible();
    await kind.getByText("Other function", { exact: true }).click();
    await popup.getByLabel(/^Programme/).fill(`Wedding reception of Anu ${run}`);
    await expect(kind.getByLabel("Other function")).toBeChecked();
    await kind.getByText("Wedding", { exact: true }).click();
    await popup.getByLabel("Starts at").fill("19:00");
    await popup.getByRole("button", { name: "Add to schedule" }).click();
    await expect(popup).toBeHidden();
    const rows = (await db.query(`SELECT id, kind FROM programmes WHERE title = $1`, [`Wedding reception of Anu ${run}`])).rows;
    expect(rows).toEqual([expect.objectContaining({ kind: "WEDDING" })]);
    made.added = rows[0].id;
    await page.goto(`/programmes/${made.added}`);
    await expect(page.getByText(/^Wedding · /)).toBeVisible();
  });

  test("the job makes one task each, for the Primary PA in their language, and never twice", async () => {
    expect(job().made).toBe(2);
    expect(await tasks()).toEqual([
      { title: `കല്യാണ ആശംസ അറിയിക്കുക: E2E wedding cancelled ${run}`, assigneeId: pa, programmeId: made["wedding cancelled"], status: "OPEN", due: "2027-02-11 10:00" },
      { title: `ജന്മദിന ആശംസ അറിയിക്കുക: E2E birthday not marked ${run}`, assigneeId: pa, programmeId: made["birthday not marked"], status: "OPEN", due: expect.stringMatching(/ 10:00$/) },
    ]);
    const notes = (await db.query(`SELECT kind, title FROM notifications WHERE "userId" = $1 AND kind LIKE 'task.%'`, [pa])).rows;
    expect(notes).toEqual([
      { kind: "task.new", title: "പുതിയ ജോലി: ആശംസ അറിയിക്കുക" },
      { kind: "task.new", title: "പുതിയ ജോലി: ആശംസ അറിയിക്കുക" },
    ]);
    // Brought back and cancelled again: still one task.
    await db.query(`UPDATE programmes SET status = 'PLANNED' WHERE id = $1`, [made["wedding cancelled"]]);
    await db.query(`UPDATE programmes SET status = 'CANCELLED' WHERE id = $1`, [made["wedding cancelled"]]);
    expect(job().made).toBe(0);
    expect(await tasks()).toHaveLength(2);
  });

  test("the task is on the Tasks page and can be marked done", async ({ page }) => {
    const title = `ജന്മദിന ആശംസ അറിയിക്കുക: E2E birthday not marked ${run}`;
    await page.goto("/tasks");
    await expect(page.getByRole("main").getByText(title)).toBeVisible();
    await page.getByRole("checkbox", { name: `Mark “${title}” as done` }).or(page.getByRole("button", { name: `Mark “${title}” as done` })).click();
    await expect.poll(async () => (await tasks()).find((t) => t.title === title)?.status).toBe("DONE");
  });

  test("when the programme is deleted, its task goes with it and does not become office-wide", async ({ page }) => {
    const id = made["wedding cancelled"];
    await page.goto(`/programmes/${id}`);
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete programme" }).click();
    await expect(page).toHaveURL(/\/programmes$/);
    const left = (await db.query(`SELECT count(*) FROM tasks WHERE title = $1`, [`കല്യാണ ആശംസ അറിയിക്കുക: E2E wedding cancelled ${run}`])).rows[0].count;
    expect(Number(left)).toBe(0);
  });
});
