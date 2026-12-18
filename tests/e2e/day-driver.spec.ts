import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// Who drives on a day: the usual driver comes by himself, another one can be chosen for one day.
const run = Date.now();
const D1 = "2027-08-10";
const D2 = "2027-08-11";
const D3 = "2027-08-12";
const ANIL = `E2E Anil ${run}`;
const BIJU = `E2E Biju ${run}`;
const LEFT = `E2E Drove before ${run}`;
let db: pg.Client;
let mine: string;
let other: string;
const ids: Record<string, string> = {};
const programmes: string[] = [];
const insert = async (sql: string, values: unknown[]) => (await db.query(`${sql} RETURNING id`, values)).rows[0].id as string;
const stored = async () => (await db.query(`SELECT d.date::text AS date, d."everyDay", coalesce(x.name, 'nobody') AS name FROM day_drivers d LEFT JOIN drivers x ON x.id = d."driverId" WHERE d."executiveId" = $1 ORDER BY d.date, d."everyDay" DESC`, [mine])).rows as { date: string; everyDay: boolean; name: string }[];
const openDay = async (page: Page, date: string) => {
  await page.goto(`/calendar?view=day&date=${date}&exec=${mine}`);
  await expect(page.getByRole("main").getByText(`E2E drive ${date} ${run}`).filter({ visible: true }).first()).toBeVisible();
};
const line = (page: Page, text: string) => expect(page.getByRole("main").locator("p", { hasText: /^Driver: / })).toHaveText(`Driver: ${text}`);
const popup = async (page: Page, name: "Choose" | "Change") => {
  await page.getByRole("button", { name: `${name} the driver` }).click();
  return page.getByRole("dialog", { name: "Who drives" });
};

test.describe("the driver of the day", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ storageState: authFile("admin") });

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    mine = await insert(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [`E2E Driven ${run}`]);
    other = await insert(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [`E2E Not driven ${run}`]);
    for (const [k, name, drives] of [["anil", ANIL, true], ["biju", BIJU, true], ["left", LEFT, false]] as const) {
      ids[k] = await insert(`INSERT INTO drivers (id, name, "isDriver", active, "updatedAt") VALUES (gen_random_uuid(), $1, $2, true, now())`, [name, drives]);
    }
    for (const d of [D1, D2, D3]) {
      programmes.push(await insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'PLANNED', now())`, [mine, `E2E drive ${d} ${run}`, `${d}T05:00:00Z`, `${d}T06:00:00Z`]));
    }
  });
  test.afterAll(async () => {
    const staff = [ids.anil, ids.biju, ids.left];
    await db.query(`DELETE FROM reminder_log WHERE key LIKE ANY($1::text[])`, [staff.map((s) => `sheet%${s}%`)]);
    for (const t of ["day_drivers", "day_confirmations", "day_people"]) await db.query(`DELETE FROM ${t} WHERE "executiveId" = ANY($1::uuid[])`, [[mine, other]]);
    await db.query(`DELETE FROM journeys WHERE "executiveId" = $1`, [mine]);
    await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[])`, [programmes]);
    await db.query(`DELETE FROM drivers WHERE id = ANY($1::uuid[])`, [staff]);
    await db.query(`DELETE FROM executives WHERE id = ANY($1::uuid[])`, [[mine, other]]);
    await db.end();
  });

  test("on a phone: the usual driver is chosen with one tap and then comes by himself every day", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("admin"), viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await openDay(page, D2);
    await line(page, "not chosen yet");
    const dialog = await popup(page, "Choose");
    // Somebody who does not drive cannot be chosen; without a usual driver the choice is for every day.
    await expect(dialog.getByText(LEFT)).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Every day from here" })).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await dialog.getByRole("button", { name: ANIL }).dblclick();
    await expect(dialog).toBeHidden();
    await line(page, ANIL);
    await openDay(page, D3);
    await line(page, ANIL);
    // What was before stays as it was.
    await openDay(page, D1);
    await line(page, "not chosen yet");
    expect(await stored()).toEqual([{ date: D2, everyDay: true, name: ANIL }]);
    expect((await db.query(`SELECT summary FROM audit_logs WHERE action = 'day.driver' AND "entityId" = $1`, [mine])).rows).toHaveLength(1);
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test("another driver for one day only, then back to the usual one", async ({ page }) => {
    await openDay(page, D2);
    let dialog = await popup(page, "Change");
    await expect(dialog.getByRole("button", { name: "Only this day" })).toHaveAttribute("aria-pressed", "true");
    await dialog.getByRole("button", { name: BIJU }).click();
    await expect(dialog).toBeHidden();
    await line(page, BIJU);
    await openDay(page, D3);
    await line(page, ANIL);
    dialog = await popup(page, "Change");
    await dialog.getByRole("button", { name: "No driver" }).click();
    await expect(dialog).toBeHidden();
    await line(page, "No driver");
    dialog = await popup(page, "Change");
    await dialog.getByRole("button", { name: ANIL }).click();
    await expect(dialog).toBeHidden();
    await line(page, ANIL);
    // Back to the usual one: nothing is kept for that day.
    expect(await stored()).toEqual([{ date: D2, everyDay: true, name: ANIL }, { date: D2, everyDay: false, name: BIJU }]);
  });

  test("a new trip of that day starts with the driver of the day, and he is not listed twice", async ({ page }) => {
    await page.goto(`/travel/new?exec=${mine}&date=${D2}`);
    await expect(page.getByLabel("Driver", { exact: true })).toHaveValue(ids.biju);
    await page.goto(`/travel/new?exec=${mine}&date=${D3}`);
    await expect(page.getByLabel("Driver", { exact: true })).toHaveValue(ids.anil);
    await openDay(page, D3);
    await page.getByRole("button", { name: "Add people" }).click();
    const people = page.getByRole("dialog", { name: "Who goes along" });
    await expect(people.getByText(BIJU)).toBeVisible();
    await expect(people.getByText(ANIL)).toHaveCount(0);
  });

  test("a confirmed day shows as changed when its driver is another one", async ({ page }) => {
    await openDay(page, D3);
    await page.getByRole("button", { name: "Confirm this day" }).click();
    await expect(page.getByText("Day confirmed")).toBeVisible();
    const dialog = await popup(page, "Change");
    await dialog.getByRole("button", { name: BIJU }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Changed after it was confirmed")).toBeVisible();
  });

  test("the driver of the day gets the whole day on Telegram", async () => {
    await db.query(`INSERT INTO driver_telegram_links (id, "driverId", "telegramUserId", "chatId", "linkedAt") VALUES (gen_random_uuid(), $1, $2, $2, '2027-08-01')`, [ids.biju, `9${run}`]);
    const go = (at: string) => {
      const out = execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "--conditions=react-server", "tests/e2e/staff-messages-run.ts", at], { encoding: "utf8", env: { ...process.env, DATABASE_URL: envValue("DATABASE_URL") } });
      return JSON.parse(out.slice(out.indexOf("RESULT ") + 7)).sent as { chat: string; text: string }[];
    };
    go(`${D1}T15:30:00Z`); // noticed first, sent when it has not changed for some minutes
    const sheets = go(`${D1}T15:45:00Z`).filter((m) => m.chat === `9${run}`);
    expect(sheets).toHaveLength(1);
    expect(sheets[0].text).toContain(`E2E drive ${D2} ${run}`);
    // Somebody who does not drive any more (other work now) is not sent the executive's days.
    await db.query(`UPDATE drivers SET "isDriver" = false WHERE id = $1`, [ids.biju]);
    try {
      go(`${D2}T15:30:00Z`);
      expect(go(`${D2}T15:45:00Z`).filter((m) => m.chat === `9${run}` && m.text.includes(`E2E drive ${D3}`))).toEqual([]);
    } finally {
      await db.query(`UPDATE drivers SET "isDriver" = true WHERE id = $1`, [ids.biju]);
    }
    await db.query(`DELETE FROM driver_telegram_links WHERE "driverId" = $1`, [ids.biju]);
  });

  test("a choice somebody else made meanwhile is not replaced", async ({ page }) => {
    await openDay(page, D2);
    const dialog = await popup(page, "Change");
    await db.query(`UPDATE day_drivers SET "driverId" = NULL WHERE "executiveId" = $1 AND date = $2 AND NOT "everyDay"`, [mine, D2]);
    await dialog.getByRole("button", { name: ANIL }).click();
    await expect(dialog.getByText(/driver of this day has changed/)).toBeVisible();
    expect((await stored())[1]).toEqual({ date: D2, everyDay: false, name: "nobody" });
  });

  test("a changed form cannot reach another executive, somebody who does not drive, or the past", async ({ page, browser }) => {
    const before = await stored();
    const attempts: [string, string, RegExp][] = [
      ["button[name=driver]", ids.left, /not available any more/],
      ["button[name=driver]", "x' OR 1=1", /driver of this day has changed/],
      ["input[name=date]", "2031-01-01", /driver of this day has changed/],
    ];
    for (const [selector, value, answer] of attempts) {
      await openDay(page, D2);
      const dialog = await popup(page, "Change");
      await dialog.locator(selector).first().evaluate((el, v) => ((el as HTMLInputElement).value = v), value);
      await dialog.locator("button[name=driver]").first().click();
      await expect(dialog.getByText(answer), value).toBeVisible();
    }
    // What has been stays: "every day" cannot start in the past.
    await openDay(page, D2);
    const dialog = await popup(page, "Change");
    await dialog.getByRole("button", { name: "Every day from here" }).click();
    await dialog.locator("input[name=date]").evaluate((el) => ((el as HTMLInputElement).value = "2026-12-01"));
    await dialog.getByRole("button", { name: ANIL }).click();
    await expect(dialog.getByText(/driver of this day has changed/)).toBeVisible();
    // A PA who does not look after this executive, an executive, nobody, and another site.
    await openDay(page, D2);
    const again = await popup(page, "Change");
    const sent = page.waitForRequest((r) => Boolean(r.headers()["next-action"]));
    await again.getByRole("button", { name: "No driver" }).click(); // as it is: nothing to write
    const request = await sent;
    await expect(again).toBeHidden();
    const { "next-action": action, "content-type": type, "next-router-state-tree": tree } = request.headers();
    const body = request.postDataBuffer()!.toString("utf8").replace(/(name="[^"]*driver"\r\n\r\n)none/, `$1${ids.anil}`);
    expect(body).toContain(ids.anil);
    const send = async (who: "pa" | "executive" | "admin" | null, origin = process.env.E2E_BASE_URL!) => {
      const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: who ? authFile(who) : { cookies: [], origins: [] } });
      await ctx.request.post("/calendar", { headers: { "next-action": action, "content-type": type, "next-router-state-tree": tree, origin }, data: Buffer.from(body), maxRedirects: 0, failOnStatusCode: false });
      await ctx.close();
    };
    await send("pa");
    await send("executive");
    await send(null);
    await send("admin", "https://evil.example");
    expect(await stored()).toEqual(before);
    await send("admin"); // control: the very same copy from the right person arrives
    expect(await stored()).not.toEqual(before);
  });
});
