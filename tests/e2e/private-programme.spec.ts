import { expect, test, type Browser } from "@playwright/test";
import pg from "pg";
import { authFile, envValue, type DemoRole } from "./helpers";

// Private programmes: only the Admins, the executive and the people an Admin chose see them; the
// rest see "Busy" (time only) or nothing, as the Admin chose for each programme.
const run = Date.now();
const DAY = "2027-05-12";
const ist = (s: string) => new Date(`${s}+05:30`);
const T = { hidden: `E2E secret meeting ${run}`, busy: `E2E quiet meeting ${run}`, shared: `E2E shared meeting ${run}`, open: `E2E open meeting ${run}` };
let db: pg.Client;
let exec: string;
let pa: string;
const ids: Record<keyof typeof T, string> = { hidden: "", busy: "", shared: "", open: "" };

const as = async (browser: Browser, role: DemoRole) => {
  const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile(role) });
  return { ctx, page: await ctx.newPage() };
};
const dayText = async (browser: Browser, role: DemoRole, view: "day" | "week" | "month" = "day") => {
  const { ctx, page } = await as(browser, role);
  await page.goto(`/calendar?view=${view}&date=${DAY}&exec=${exec}`);
  await expect(page.getByRole("main").getByText(T.open).first()).toBeAttached();
  const text = await page.getByRole("main").innerText();
  const html = await page.content();
  await ctx.close();
  return { text, html };
};

test.describe("private programmes", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    exec = (await db.query(`SELECT id FROM executives WHERE name = 'Hon. Executive (demo)'`)).rows[0].id;
    pa = (await db.query(`SELECT id FROM "user" WHERE email = 'pa@demo.local'`)).rows[0].id;
    const add = async (key: keyof typeof T, privacy: string, hour: string) => {
      ids[key] = (
        await db.query(
          `INSERT INTO programmes (id, "executiveId", title, description, privacy, status, "officialStart", "officialEnd", "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'Talking points inside', $3::"ProgrammePrivacy", 'CONFIRMED', $4, $5, now()) RETURNING id`,
          [exec, T[key], privacy, ist(`${DAY}T${hour}:00`), ist(`${DAY}T${hour}:45`)],
        )
      ).rows[0].id;
    };
    await add("open", "OPEN", "09");
    await add("hidden", "HIDDEN", "11");
    await add("busy", "BUSY", "14");
    await add("shared", "HIDDEN", "17");
    await db.query(`INSERT INTO programme_access (id, "programmeId", "userId") VALUES (gen_random_uuid(), $1, $2)`, [ids.shared, pa]);
  });
  test.afterAll(async () => {
    await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[])`, [Object.values(ids)]);
    await db.end();
  });

  test("Admin and executive see every private programme whole", async ({ browser }) => {
    for (const role of ["admin", "executive"] as const) {
      const { text } = await dayText(browser, role);
      for (const t of Object.values(T)) expect(text, `${role} sees ${t}`).toContain(t);
    }
  });

  test("a PA not chosen: the hidden one is not there at all, the busy one says only Busy", async ({ browser }) => {
    for (const view of ["day", "week", "month"] as const) {
      const { text, html } = await dayText(browser, "pa", view);
      expect(html, view).not.toContain(T.hidden);
      expect(html, view).not.toContain(ids.hidden);
      expect(html, view).not.toContain(T.busy);
      expect(html, view).not.toContain(ids.busy);
      expect(html, view).not.toContain("Talking points inside");
      expect(text, view).toContain(T.shared);
      if (view === "day") expect(text).toContain("Busy");
    }
  });

  test("a PA not chosen cannot open them; the chosen one opens", async ({ browser }) => {
    const { ctx, page } = await as(browser, "pa");
    for (const key of ["hidden", "busy"] as const) {
      await page.goto(`/programmes/${ids[key]}`);
      await expect(page.getByRole("heading", { name: "Page not found" }).filter({ visible: true })).toBeVisible();
      expect(await page.content()).not.toContain(T[key]);
      await page.goto(`/programmes/${ids[key]}/edit`);
      expect(await page.content()).not.toContain(T[key]);
      await page.goto(`/programmes/${ids[key]}/brief`);
      expect(await page.content()).not.toContain(T[key]);
    }
    await page.goto(`/programmes/${ids.shared}`);
    await expect(page.getByRole("heading", { name: T.shared })).toBeVisible();
    await page.goto(`/programmes?from=${DAY}&to=${DAY}`);
    const list = await page.content();
    expect(list).not.toContain(T.hidden);
    expect(list).not.toContain(T.busy);
    await ctx.close();
  });
});
