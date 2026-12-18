import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// "Confirm this day": the office looks through a day and confirms it; a later change is shown.
const run = Date.now();
const DAY = "2027-08-11";
const BUSY = "2027-08-12"; // two programmes at the same time
const TITLE = `E2E Confirm ${run}`;
let db: pg.Client;
let mine: string;
let other: string;
const ids: Record<string, string> = {};
const insert = async (sql: string, values: unknown[]) => (await db.query(`${sql} RETURNING id`, values)).rows[0].id as string;
const programme = (executive: string, day: string, from: string, to: string, title = TITLE) =>
  insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'PLANNED', now())`, [executive, title, `${day}T${from}:00Z`, `${day}T${to}:00Z`]);
const stored = async (executive = mine, day = DAY) => (await db.query(`SELECT fingerprint FROM day_confirmations WHERE "executiveId" = $1 AND date = $2`, [executive, day])).rows.map((r) => r.fingerprint as string);
const logs = async () => (await db.query(`SELECT summary FROM audit_logs WHERE action = 'day.confirm' AND data->>'date' = $1 AND "entityId" = $2 AND "createdAt" > to_timestamp($3 / 1000.0) ORDER BY "createdAt"`, [DAY, mine, run])).rows.map((r) => r.summary as string);
const openDay = async (page: Page, date = DAY) => {
  await page.goto(`/calendar?view=day&date=${date}`);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
};
const button = (page: Page, name: string) => page.getByRole("main").getByRole("button", { name, exact: true });

test.describe("confirm a day", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ storageState: authFile("pa") });

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    mine = (await db.query(`SELECT e.id FROM executives e JOIN executive_assignments x ON x."executiveId" = e.id JOIN "user" u ON u.id = x."userId" WHERE u.email = 'pa@demo.local' AND e.name NOT LIKE 'E2E%' LIMIT 1`)).rows[0].id;
    other = await insert(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [`E2E Confirm executive ${run}`]);
    ids.a = await programme(mine, DAY, "05:00", "06:00");
    ids.b = await programme(mine, BUSY, "05:00", "06:00");
    ids.c = await programme(mine, BUSY, "05:30", "06:30");
    ids.x = await programme(other, DAY, "05:00", "06:00");
  });
  test.afterAll(async () => {
    await db.query(`DELETE FROM day_confirmations WHERE ("executiveId" = $1 AND date IN ($2, $3)) OR "executiveId" = $4`, [mine, DAY, BUSY, other]);
    await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[])`, [Object.values(ids)]);
    await db.query(`DELETE FROM executives WHERE id = $1`, [other]);
    await db.end();
  });

  test("on a phone: one tap confirms, a double tap counts once, and no programme is changed", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("pa"), viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await openDay(page);
    await button(page, "Confirm this day").dblclick();
    await expect(page.getByRole("main").getByText("Day confirmed")).toBeVisible();
    await expect(button(page, "Confirm this day")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(await stored()).toHaveLength(1);
    expect(await logs()).toHaveLength(1);
    expect((await logs())[0]).toContain("1 programme(s)");
    expect((await db.query(`SELECT status FROM programmes WHERE id = $1`, [ids.a])).rows[0].status).toBe("PLANNED");
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test("marking what happened keeps it confirmed; another time shows as changed, until confirmed again", async ({ page }) => {
    await db.query(`UPDATE programmes SET status = 'CONFIRMED' WHERE id = $1`, [ids.a]);
    await openDay(page);
    await expect(page.getByRole("main").getByText("Day confirmed")).toBeVisible();
    await db.query(`UPDATE programmes SET "officialStart" = "officialStart" + interval '15 minutes' WHERE id = $1`, [ids.a]);
    await openDay(page);
    await expect(page.getByRole("main").getByText("Changed after it was confirmed")).toBeVisible();
    await expect(page.getByRole("main").getByText("Day confirmed")).toHaveCount(0);
    await button(page, "Confirm again").click();
    await expect(page.getByRole("main").getByText("Day confirmed")).toBeVisible();
    expect(await logs()).toHaveLength(2);
  });

  test("only what the page showed is confirmed: a day that changed meanwhile is refused and shown anew", async ({ page }) => {
    await db.query(`DELETE FROM day_confirmations WHERE "executiveId" = $1 AND date = $2`, [mine, DAY]);
    await openDay(page);
    await db.query(`UPDATE programmes SET title = $2 WHERE id = $1`, [ids.a, `${TITLE} moved`]);
    await button(page, "Confirm this day").click();
    await expect(page.getByRole("main").getByText(/This day has changed/)).toBeVisible();
    await expect(page.getByRole("main").getByText(`${TITLE} moved`).filter({ visible: true }).first()).toBeVisible();
    expect(await stored()).toEqual([]);
    await button(page, "Confirm this day").click();
    await expect(page.getByRole("main").getByText("Day confirmed")).toBeVisible();
  });

  test("a day with a clash can be confirmed, and the button says so; a day that has passed cannot", async ({ page }) => {
    await openDay(page, BUSY);
    await button(page, "Confirm anyway").click();
    await expect(page.getByRole("main").getByText("Day confirmed")).toBeVisible();
    await openDay(page, "2027-08-13"); // nothing on it
    await expect(page.getByRole("main").getByRole("button", { name: /^Confirm/ })).toHaveCount(0);
    const past = new Date(Date.now() + 330 * 60_000 - 9 * 86_400_000).toISOString().slice(0, 10);
    ids.past = await programme(mine, past, "05:00", "06:00");
    await openDay(page, past);
    await expect(page.getByRole("main").getByText(TITLE).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByRole("main").getByRole("button", { name: /^Confirm/ })).toHaveCount(0);
  });

  test("a draft between two programmes changes nothing; the place itself corrected does", async ({ page }) => {
    const PLACES = "2027-08-16";
    const venue = (name: string, lat: number) => insert(`INSERT INTO venues (id, name, latitude, longitude, "updatedAt") VALUES (gen_random_uuid(), $1, $2, 76.5, now())`, [`${name} ${run}`, lat]);
    const [a, b, c] = (await Promise.all([venue("E2E Confirm place A", 9), venue("E2E Confirm place B", 9.1), venue("E2E Confirm place C", 9.2)])).sort();
    try {
      await db.query(`INSERT INTO venue_routes (id, "venueAId", "venueBId", minutes, "updatedAt") VALUES (gen_random_uuid(), $1, $2, 40, now())`, [a, b]);
      for (const [key, from, to, place] of [["p1", "04:30", "05:30", a], ["p2", "08:30", "09:30", b], ["p3", "06:30", "07:00", c]]) {
        ids[key] = await programme(mine, PLACES, from, to);
        await db.query(`UPDATE programmes SET "venueId" = $2, status = $3::"ProgrammeStatus" WHERE id = $1`, [ids[key], place, key === "p3" ? "CANCELLED" : "PLANNED"]);
      }
      await openDay(page, PLACES);
      await button(page, "Confirm this day").click();
      await expect(page.getByRole("main").getByText("Day confirmed")).toBeVisible();
      await db.query(`UPDATE programmes SET status = 'DRAFT' WHERE id = $1`, [ids.p3]);
      await openDay(page, PLACES);
      await expect(page.getByRole("main").getByText("Day confirmed")).toBeVisible();
      await db.query(`UPDATE venues SET latitude = 10.4 WHERE id = $1`, [b]);
      await openDay(page, PLACES);
      await expect(page.getByRole("main").getByText("Changed after it was confirmed")).toBeVisible();
    } finally {
      await db.query(`DELETE FROM day_confirmations WHERE "executiveId" = $1 AND date = $2`, [mine, PLACES]);
      await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[])`, [[ids.p1, ids.p2, ids.p3].filter(Boolean)]);
      await db.query(`DELETE FROM venues WHERE id = ANY($1::uuid[])`, [[a, b, c]]);
    }
  });

  test("a clash that appeared after the page was shown is not accepted unseen", async ({ page }) => {
    const LATE = "2027-08-17";
    const places = [await insert(`INSERT INTO venues (id, name, latitude, longitude, "updatedAt") VALUES (gen_random_uuid(), $1, 9, 76.5, now())`, [`E2E Confirm near ${run}`]), await insert(`INSERT INTO venues (id, name, latitude, longitude, "updatedAt") VALUES (gen_random_uuid(), $1, 9.2, 76.5, now())`, [`E2E Confirm far ${run}`])];
    try {
      ids.q1 = await programme(mine, LATE, "04:30", "05:30");
      ids.q2 = await programme(mine, LATE, "07:00", "08:00");
      for (const [i, id] of [ids.q1, ids.q2].entries()) await db.query(`UPDATE programmes SET "venueId" = $2 WHERE id = $1`, [id, places[i]]);
      await openDay(page, LATE);
      await expect(button(page, "Confirm this day")).toBeVisible();
      // An earlier trip between the two places now says the road takes 4 hours: the estimate alone changes.
      ids.old = await programme(mine, "2027-03-01", "04:30", "05:30");
      ids.old2 = await programme(mine, "2027-03-01", "10:30", "11:30");
      for (const [i, id] of [ids.old, ids.old2].entries()) await db.query(`UPDATE programmes SET "venueId" = $2 WHERE id = $1`, [id, places[i]]);
      ids.trip = await insert(`INSERT INTO journeys (id, "executiveId", origin, destination, "fromProgrammeId", "toProgrammeId", "plannedDeparture", "plannedArrival", "updatedAt") VALUES (gen_random_uuid(), $1, 'Near', 'Far', $2, $3, '2027-03-01T05:30:00Z', '2027-03-01T09:30:00Z', now())`, [mine, ids.old, ids.old2]);
      await button(page, "Confirm this day").click();
      await expect(page.getByRole("main").getByText(/This day has changed/)).toBeVisible();
      expect(await stored(mine, LATE)).toEqual([]);
      await button(page, "Confirm anyway").click();
      await expect(page.getByRole("main").getByText("Day confirmed")).toBeVisible();
    } finally {
      await db.query(`DELETE FROM day_confirmations WHERE "executiveId" = $1 AND date = $2`, [mine, LATE]);
      if (ids.trip) await db.query(`DELETE FROM journeys WHERE id = $1`, [ids.trip]);
      await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[])`, [[ids.q1, ids.q2, ids.old, ids.old2].filter(Boolean)]);
      await db.query(`DELETE FROM venues WHERE id = ANY($1::uuid[])`, [places]);
      delete ids.trip;
    }
  });

  test("another PA's executive, an executive, no login or another site confirms nothing", async ({ page, browser }) => {
    await db.query(`DELETE FROM day_confirmations WHERE "executiveId" = $1 AND date = $2`, [mine, DAY]);
    await openDay(page);
    const sent = page.waitForRequest((r) => Boolean(r.headers()["next-action"]));
    await button(page, "Confirm this day").click();
    const request = await sent;
    await expect(page.getByRole("main").getByText("Day confirmed")).toBeVisible();
    await db.query(`DELETE FROM day_confirmations WHERE "executiveId" = $1 AND date = $2`, [mine, DAY]);
    const { "next-action": action, "content-type": type, "next-router-state-tree": tree } = request.headers();
    const body = request.postDataBuffer()!.toString("utf8");
    expect(body).toContain(mine);
    const send = async (who: "superadmin" | "pa" | "executive" | null, data = body, origin = process.env.E2E_BASE_URL!) => {
      const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: who ? authFile(who) : { cookies: [], origins: [] } });
      await ctx.request.post("/calendar", { headers: { "next-action": action, "content-type": type, "next-router-state-tree": tree, origin }, data: Buffer.from(data), maxRedirects: 0, failOnStatusCode: false });
      await ctx.close();
    };
    await send("executive");
    await send(null);
    await send("pa", body, "https://evil.example");
    await send("pa", body.replaceAll(mine, other));
    await send("pa", body.replaceAll(DAY, "2020-08-11"));
    expect(await stored()).toEqual([]);
    expect(await stored(other)).toEqual([]);
    await send("pa"); // control: the very same copy from the right person arrives
    expect(await stored()).toHaveLength(1);
  });

  test("the executive sees that the day is confirmed, in Malayalam too, without a button", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("executive") });
    await ctx.addCookies([{ name: "es-lang", value: "ml", url: process.env.E2E_BASE_URL! }]);
    const page = await ctx.newPage();
    await openDay(page);
    await expect(page.getByRole("main").getByText("ദിവസം ഉറപ്പിച്ചു")).toBeVisible();
    await db.query(`UPDATE programmes SET "officialEnd" = "officialEnd" + interval '15 minutes' WHERE id = $1`, [ids.a]);
    await openDay(page);
    await expect(page.getByRole("main").getByText("ഉറപ്പിച്ച ശേഷം മാറ്റം വന്നു")).toBeVisible();
    await expect(button(page, "വീണ്ടും ഉറപ്പിക്കുക")).toHaveCount(0);
    await ctx.close();
  });

  test("a trip tonight to a hidden programme tomorrow: a PA not given it confirms what they see, and its changes stay unseen", async ({ page }) => {
    const day = "2027-08-20";
    const open = await programme(mine, day, "05:00", "06:00", `${TITLE} open`);
    const secret = await insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, privacy, "updatedAt") VALUES (gen_random_uuid(), $1, $2, '2027-08-21T01:00:00Z', '2027-08-21T02:00:00Z', 'CONFIRMED', 'HIDDEN', now())`, [mine, `${TITLE} secret`]);
    const trip = await insert(`INSERT INTO journeys (id, "executiveId", origin, destination, "toProgrammeId", "plannedDeparture", "plannedArrival", "updatedAt") VALUES (gen_random_uuid(), $1, 'Home', 'Far away', $2, '2027-08-20T15:00:00Z', '2027-08-20T20:00:00Z', now())`, [mine, secret]);
    try {
      await openDay(page, day);
      await button(page, "Confirm this day").click();
      await expect(page.getByRole("main").getByText("Day confirmed")).toBeVisible();
      await db.query(`UPDATE journeys SET "plannedDeparture" = '2027-08-20T14:00:00Z' WHERE id = $1`, [trip]);
      await openDay(page, day);
      await expect(page.getByRole("main").getByText("Day confirmed")).toBeVisible();
      await expect(page.getByRole("main").getByText("Changed after it was confirmed")).toHaveCount(0);
    } finally {
      await db.query(`DELETE FROM journeys WHERE id = $1`, [trip]);
      await db.query(`DELETE FROM day_confirmations WHERE "executiveId" = $1 AND date = $2`, [mine, day]);
      await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[])`, [[open, secret]]);
    }
  });
});
