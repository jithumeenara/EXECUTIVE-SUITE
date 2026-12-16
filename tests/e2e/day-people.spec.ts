import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// Who goes along on a day: ticked in one popup on the day's card. A far-off day and people of its own.
const run = Date.now();
const DAY = "2027-07-14";
const NEXT = "2027-07-15";
const DRIVER = `E2E People driver ${run}`;
const GUNMAN = `E2E People gunman ${run}`;
const LEFT = `E2E People left ${run}`;
const OTHER_PA = `E2E People other PA ${run}`;
let db: pg.Client;
let mine: string;
let other: string;
const ids: Record<string, string> = {};
const insert = async (sql: string, values: unknown[]) => (await db.query(`${sql} RETURNING id`, values)).rows[0].id as string;
const rows = async (date: string) =>
  (await db.query(`SELECT d.name, p."startsAt"::text AS "startsAt", p."endsAt"::text AS "endsAt" FROM day_people p LEFT JOIN drivers d ON d.id = p."driverId" WHERE p."executiveId" = $1 AND p.date = $2 ORDER BY d.name`, [mine, date])).rows as { name: string; startsAt: string | null; endsAt: string | null }[]; // UTC, as stored
const openDay = async (page: Page, date = DAY) => {
  await page.goto(`/calendar?view=day&date=${date}`);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
};
const list = (page: Page) => page.getByRole("main").getByRole("list", { name: "Who goes along" });

test.describe("who goes along on a day", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ storageState: authFile("pa") });

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    mine = (await db.query(`SELECT e.id FROM executives e JOIN executive_assignments x ON x."executiveId" = e.id JOIN "user" u ON u.id = x."userId" WHERE u.email = 'pa@demo.local' AND e.name NOT LIKE 'E2E%' LIMIT 1`)).rows[0].id;
    other = await insert(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [`E2E People executive ${run}`]);
    for (const [k, name, active] of [["driver", DRIVER, true], ["gunman", GUNMAN, true], ["left", LEFT, false]] as const) {
      ids[k] = await insert(`INSERT INTO drivers (id, name, "isDriver", active, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now())`, [name, k === "driver", active]);
    }
    ids.otherPa = await insert(`INSERT INTO "user" (id, name, email, "emailVerified", role, "createdAt", "updatedAt") VALUES ($1, $2, $3, true, 'pa', now(), now())`, [`e2epeople${run}`, OTHER_PA, `e2e-people-${run}@test.local`]);
    for (const [k, d] of [["p1", DAY], ["p2", NEXT]] as const) {
      ids[k] = await insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'PLANNED', now())`, [mine, `E2E people ${run}`, `${d}T05:00:00Z`, `${d}T06:00:00Z`]);
    }
  });
  test.afterAll(async () => {
    const staff = [ids.driver, ids.gunman, ids.left];
    await db.query(`DELETE FROM day_people WHERE ("executiveId" = $1 AND date IN ($2, $3)) OR "executiveId" = $4 OR "driverId" = ANY($5::uuid[])`, [mine, DAY, NEXT, other, staff]);
    await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[])`, [[ids.p1, ids.p2]]);
    await db.query(`DELETE FROM drivers WHERE id = ANY($1::uuid[])`, [staff]);
    await db.query(`DELETE FROM "user" WHERE id = $1`, [ids.otherPa]);
    await db.query(`DELETE FROM executives WHERE id = $1`, [other]);
    await db.end();
  });

  test("on a phone: tick two people, one joins at two; a double tap saves once", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("pa"), viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await openDay(page);
    await expect(page.getByRole("main").getByText("Nobody added yet")).toBeVisible();
    await page.getByRole("button", { name: "Add people" }).tap();
    const dialog = page.getByRole("dialog", { name: "Who goes along" });
    // Somebody who left, and a PA of another executive, cannot be chosen.
    await expect(dialog.getByText(DRIVER)).toBeVisible();
    await expect(dialog.getByText(LEFT)).toHaveCount(0);
    await expect(dialog.getByText(OTHER_PA)).toHaveCount(0);
    await dialog.getByRole("checkbox", { name: DRIVER }).check();
    await dialog.getByRole("checkbox", { name: GUNMAN }).check();
    await dialog.getByRole("button", { name: `${GUNMAN}: Whole day` }).tap();
    await dialog.getByLabel("From").fill("14:00");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await dialog.getByRole("button", { name: "Save" }).dblclick();
    await expect(dialog).toBeHidden();
    await expect(list(page).getByRole("listitem")).toHaveText([DRIVER, `${GUNMAN} from 14:00`]);
    expect(await rows(DAY)).toEqual([{ name: DRIVER, startsAt: null, endsAt: null }, { name: GUNMAN, startsAt: `${DAY} 08:30:00`, endsAt: null }]);
    const log = (await db.query(`SELECT summary FROM audit_logs WHERE action = 'day.people' AND summary LIKE $1`, [`%${run}%`])).rows;
    expect(log).toHaveLength(1);
    expect(log[0].summary).toContain(`${GUNMAN} from 14:00`);
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test("the next day starts from the same people, and is saved only when the person says so", async ({ page }) => {
    await openDay(page, NEXT);
    await expect(page.getByRole("main").getByText("Nobody added yet")).toBeVisible();
    await page.getByRole("button", { name: "Add people" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(/Same people as on .*14 Jul/)).toBeVisible();
    await expect(dialog.getByRole("checkbox", { name: DRIVER })).toBeChecked();
    expect(await rows(NEXT)).toEqual([]);
    await dialog.getByRole("checkbox", { name: GUNMAN }).uncheck();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(list(page).getByRole("listitem")).toHaveText([DRIVER]);
  });

  test("an end before the start is refused and nothing is saved", async ({ page }) => {
    await openDay(page);
    await page.getByRole("main").getByRole("button", { name: "Change", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Until").fill("13:00");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog.getByText(`${GUNMAN}: the end time must be after the start time.`)).toBeVisible();
    expect((await rows(DAY))[1].endsAt).toBeNull();
  });

  test("a list somebody else changed meanwhile is not overwritten", async ({ page }) => {
    await openDay(page);
    await page.getByRole("main").getByRole("button", { name: "Change", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await db.query(`UPDATE day_people SET "startsAt" = NULL WHERE "driverId" = $1 AND date = $2`, [ids.gunman, DAY]);
    await dialog.getByRole("checkbox", { name: DRIVER }).uncheck();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog.getByText(/people have changed/)).toBeVisible();
    expect((await rows(DAY)).map((r) => r.name)).toEqual([DRIVER, GUNMAN]);
    // As the message says: closed and opened again it shows the new list, and can be saved.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.getByRole("main").getByRole("button", { name: "Change", exact: true }).click();
    await dialog.getByRole("button", { name: `${GUNMAN}: Whole day` }).click();
    await dialog.getByLabel("From").fill("14:00");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    expect((await rows(DAY))[1].startsAt).toBe(`${DAY} 08:30:00`);
  });

  test("a day without programmes still shows the people on it; a day too far off has no button", async ({ page }) => {
    const empty = "2027-07-18"; // a Sunday of its own
    const add = page.getByRole("main").getByRole("button", { name: "Add people" });
    await openDay(page, empty);
    await expect(add).toHaveCount(0);
    await db.query(`INSERT INTO day_people (id, "executiveId", date, "driverId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now())`, [mine, empty, ids.driver]);
    try {
      await openDay(page, empty);
      await expect(list(page).getByRole("listitem")).toHaveText([DRIVER]);
      await expect(page.getByRole("main").getByRole("button", { name: "Change", exact: true })).toBeVisible();
    } finally {
      await db.query(`DELETE FROM day_people WHERE "executiveId" = $1 AND date = $2`, [mine, empty]);
    }
    const far = await insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, '2029-07-18T05:00:00Z', '2029-07-18T06:00:00Z', 'PLANNED', now())`, [mine, `E2E people far ${run}`]);
    try {
      await openDay(page, "2029-07-18");
      await expect(page.getByRole("main").getByText(`E2E people far ${run}`).filter({ visible: true }).first()).toBeVisible();
      await expect(add).toHaveCount(0);
    } finally {
      await db.query(`DELETE FROM programmes WHERE id = $1`, [far]);
    }
  });

  test("the same request from an executive, without a login or from another site changes nothing", async ({ page, browser }) => {
    await openDay(page, NEXT);
    await page.getByRole("main").getByRole("button", { name: "Change", exact: true }).click();
    const dialog = page.getByRole("dialog");
    const sent = page.waitForRequest((r) => Boolean(r.headers()["next-action"]));
    await dialog.getByRole("button", { name: "Save" }).click(); // the same list: nothing to write
    const request = await sent;
    await expect(dialog).toBeHidden();
    const { "next-action": action, "content-type": type, "next-router-state-tree": tree } = request.headers();
    const body = request.postDataBuffer()!.toString("utf8").replace(/(name="person"\r\n\r\n)[^\r]*/, `$1d:${ids.gunman}`).replace(/(name="[^"]*person"\r\n\r\n)[^\r]*/, `$1d:${ids.gunman}`);
    expect(body).toContain(`\r\nd:${ids.gunman}\r\n`);
    const send = async (who: "pa" | "executive" | null, origin = process.env.E2E_BASE_URL!) => {
      const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: who ? authFile(who) : { cookies: [], origins: [] } });
      await ctx.request.post("/calendar", { headers: { "next-action": action, "content-type": type, "next-router-state-tree": tree, origin }, data: Buffer.from(body), maxRedirects: 0, failOnStatusCode: false });
      await ctx.close();
    };
    await send("executive");
    await send(null);
    await send("pa", "https://evil.example");
    expect((await rows(NEXT)).map((r) => r.name)).toEqual([DRIVER]);
    await send("pa"); // control: the very same copy from the right person arrives
    expect((await rows(NEXT)).map((r) => r.name)).toEqual([GUNMAN]);
  });

  test("a changed form cannot reach another executive, another office's people or a past it does not know", async ({ page }) => {
    const attempts: [string, string, RegExp][] = [
      ["input[name=executive]", other, /do not have permission/],
      ["input[name=person]:checked", `d:${ids.left}`, /people have changed/],
      ["input[name=person]:checked", `u:${ids.otherPa}`, /people have changed/],
      ["input[name=person]:checked", "u:x' OR 1=1", /people have changed/],
      ["input[name=date]", "2031-01-01", /people have changed/],
    ];
    const before = await rows(DAY);
    for (const [selector, value, answer] of attempts) {
      await openDay(page);
      await page.getByRole("main").getByRole("button", { name: "Change", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog.locator(selector).first().evaluate((el, v) => ((el as HTMLInputElement).value = v), value);
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog.getByText(answer), value).toBeVisible();
    }
    expect(await rows(DAY)).toEqual(before);
    expect((await db.query(`SELECT 1 FROM day_people WHERE "executiveId" = $1 OR "driverId" = $2 OR "userId" = $3`, [other, ids.left, ids.otherPa])).rowCount).toBe(0);
  });

  test("the driver of the day's trip is there without being added; only those who manage staff can add somebody new", async ({ page, browser }) => {
    const TRIP_DAY = "2027-07-19";
    const trip = await insert(`INSERT INTO journeys (id, "executiveId", origin, destination, "plannedDeparture", "plannedArrival", "updatedAt") VALUES (gen_random_uuid(), $1, 'Office', 'Hall', $2, $3, now())`, [mine, `${TRIP_DAY}T04:00:00Z`, `${TRIP_DAY}T04:40:00Z`]);
    try {
      await insert(`INSERT INTO journey_segments (id, "journeyId", position, mode, "fromPlace", "toPlace", "departAt", "arriveAt", "driverId", "driverName", "updatedAt") VALUES (gen_random_uuid(), $1, 1, 'ROAD_OWN_CAR', 'Office', 'Hall', $2, $3, $4, $5, now())`, [trip, `${TRIP_DAY}T04:00:00Z`, `${TRIP_DAY}T04:40:00Z`, ids.driver, DRIVER]);
      await openDay(page, TRIP_DAY);
      await expect(list(page).getByRole("listitem")).toHaveText([`${DRIVER} · driver`]);
      await page.getByRole("button", { name: "Add people" }).click();
      const dialog = page.getByRole("dialog", { name: "Who goes along" });
      await expect(dialog.getByRole("listitem").filter({ hasText: DRIVER })).toContainText("Driver, from the trip");
      await expect(dialog.getByRole("checkbox", { name: DRIVER })).toHaveCount(0);
      await expect(dialog.getByRole("link", { name: /Not on the list/ })).toHaveCount(0); // a PA does not add staff
      await dialog.getByRole("checkbox", { name: GUNMAN }).check();
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog).toBeHidden();
      await expect(list(page).getByRole("listitem")).toHaveText([`${DRIVER} · driver`, GUNMAN]);
      expect((await rows(TRIP_DAY)).map((r) => r.name)).toEqual([GUNMAN]); // the driver comes from the trip, not stored
      // A name typed for the office's own car counts too; the driver of an arranged car does not.
      await db.query(`UPDATE journey_segments SET "driverId" = NULL, "driverName" = 'Typed Name' WHERE "journeyId" = $1`, [trip]);
      await openDay(page, TRIP_DAY);
      await expect(list(page).getByRole("listitem")).toHaveText(["Typed Name · driver", GUNMAN]);
      await db.query(`UPDATE journey_segments SET mode = 'ROAD_ARRANGED_CAR' WHERE "journeyId" = $1`, [trip]);
      await openDay(page, TRIP_DAY);
      await expect(list(page).getByRole("listitem")).toHaveText([GUNMAN]);
      await db.query(`UPDATE journey_segments SET mode = 'ROAD_OWN_CAR', "driverId" = $2, "driverName" = $3 WHERE "journeyId" = $1`, [trip, ids.driver, DRIVER]);
      // The trip is cancelled: no driver that day.
      await db.query(`UPDATE journeys SET status = 'CANCELLED' WHERE id = $1`, [trip]);
      await openDay(page, TRIP_DAY);
      await expect(page.getByRole("main").getByText(DRIVER)).toHaveCount(0);

      const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("admin") });
      const lead = await ctx.newPage();
      await lead.goto(`/calendar?view=day&date=${DAY}&exec=${mine}`);
      await lead.getByRole("main").getByRole("button", { name: /^(Add people|Change)$/ }).click();
      await expect(lead.getByRole("dialog").getByRole("link", { name: /Not on the list/ })).toHaveAttribute("href", "/settings/staff");
      await ctx.close();
    } finally {
      await db.query(`DELETE FROM day_people WHERE "executiveId" = $1 AND date = $2`, [mine, TRIP_DAY]);
      await db.query(`DELETE FROM journeys WHERE id = $1`, [trip]);
    }
  });

  test("somebody who stopped working here is marked, and can be taken off", async ({ page }) => {
    await db.query(`UPDATE drivers SET active = false WHERE id = $1`, [ids.gunman]);
    await openDay(page);
    await expect(list(page).getByRole("listitem").filter({ hasText: GUNMAN })).toContainText("not available");
    await page.getByRole("main").getByRole("button", { name: "Change", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("checkbox", { name: GUNMAN }).uncheck();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(list(page).getByRole("listitem")).toHaveText([DRIVER]);
  });
});

test("the executive sees who goes along, without a button to change it; in Malayalam too", async ({ browser }) => {
  const client = new pg.Client({ connectionString: envValue("DATABASE_URL") });
  await client.connect();
  const name = `E2E People seen ${run}`;
  const date = "2027-07-16";
  const exec = (await client.query(`SELECT e.id FROM executives e JOIN "user" u ON u.id = e."userId" WHERE u.email = 'executive@demo.local'`)).rows[0].id;
  const driver = (await client.query(`INSERT INTO drivers (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING id`, [name])).rows[0].id;
  const programme = (await client.query(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'PLANNED', now()) RETURNING id`, [exec, name, `${date}T05:00:00Z`, `${date}T06:00:00Z`])).rows[0].id;
  await client.query(`INSERT INTO day_people (id, "executiveId", date, "driverId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now())`, [exec, date, driver]);
  const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("executive") });
  try {
    await ctx.addCookies([{ name: "es-lang", value: "ml", url: process.env.E2E_BASE_URL! }]);
    const page = await ctx.newPage();
    await page.goto(`/calendar?view=day&date=${date}`);
    await expect(page.getByRole("list", { name: "കൂടെ ആരൊക്കെ" }).getByText(name)).toBeVisible();
    await expect(page.getByRole("main").getByRole("button", { name: "മാറ്റുക", exact: true })).toHaveCount(0);
  } finally {
    await ctx.close();
    await client.query(`DELETE FROM day_people WHERE "driverId" = $1`, [driver]);
    await client.query(`DELETE FROM programmes WHERE id = $1`, [programme]);
    await client.query(`DELETE FROM drivers WHERE id = $1`, [driver]);
    await client.end();
  }
});
