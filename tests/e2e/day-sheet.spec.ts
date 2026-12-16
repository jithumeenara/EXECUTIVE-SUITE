import { expect, test } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// One day on one card: one line that says whether it works, then programmes, every trip and its driver
// in time order, with a button to call. A far-off day of its own.
const run = Date.now();
const DAY = "2027-06-16";
const EMPTY = "2027-06-17";
let db: pg.Client;
const ids: Record<string, string> = {};
const insert = async (sql: string, values: unknown[]) => (await db.query(`${sql} RETURNING id`, values)).rows[0].id as string;
const utc = (t: string) => new Date(`${DAY}T${t}:00+05:30`).toISOString();
const programme = (title: string, start: string, end: string, venue: string) =>
  insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", "venueId", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, 'PLANNED', now())`, [ids.mine, `${title} ${run}`, utc(start), utc(end), venue]);
async function trip(from: string, to: string, start: string, end: Date | string, link: [string | null, string | null], leg: Record<string, string | null>) {
  const arrive = typeof end === "string" ? utc(end) : end.toISOString();
  const id = await insert(`INSERT INTO journeys (id, "executiveId", "fromProgrammeId", "toProgrammeId", origin, destination, "plannedDeparture", "plannedArrival", "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, now())`, [ids.mine, ...link, from, to, utc(start), arrive]);
  await db.query(
    `INSERT INTO journey_segments (id, "journeyId", position, mode, "fromPlace", "toPlace", "departAt", "arriveAt", reference, "driverName", "driverPhoneSealed", "vehicleNumber", "pickupPoint", "pickupStatus", "updatedAt") VALUES (gen_random_uuid(), $1, 1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now())`,
    [id, leg.mode, from, to, utc(start), arrive, leg.reference ?? null, leg.driver ?? null, leg.phone ?? null, leg.vehicle ?? null, leg.point ?? null, leg.pickup ?? "NOT_NEEDED"],
  );
  return id;
}

test.describe("the day on one card", () => {
  test.use({ storageState: authFile("pa") });
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    ids.mine = (await db.query(`SELECT e.id FROM executives e JOIN executive_assignments x ON x."executiveId" = e.id JOIN "user" u ON u.id = x."userId" WHERE u.role = 'pa' AND e.name NOT LIKE 'E2E%' LIMIT 1`)).rows[0].id;
    // The demo driver's sealed phone (+91 90000 00002): sealed for this field, so a copy opens too.
    const phone = (await db.query(`SELECT "driverPhoneSealed" AS p FROM journey_segments WHERE "driverName" = 'Rahim' AND "driverPhoneSealed" IS NOT NULL LIMIT 1`)).rows[0].p;
    ids.north = await insert(`INSERT INTO venues (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [`E2E Day north ${run}`]);
    ids.south = await insert(`INSERT INTO venues (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [`E2E Day south ${run}`]);
    ids.a = await programme("E2E day first", "10:00", "11:00", ids.north);
    ids.b = await programme("E2E day second", "14:00", "15:00", ids.south);
    ids.out = await trip("Guest house", "Day north", "08:30", "09:30", [null, ids.a], { mode: "ROAD_OWN_CAR", driver: "Suresh", phone, vehicle: "KL 01 AB 1234", point: "Guest house, gate 2", pickup: "CONFIRMED" });
    ids.mid = await trip("Day north", "Day south", "11:15", "13:15", [ids.a, ids.b], { mode: "ROAD_ARRANGED_CAR", point: "Main gate", pickup: "PENDING" });
    ids.home = await trip("Day south", "Kochi", "20:00", new Date(Date.parse(utc("20:00")) + 6 * 3_600_000), [ids.b, null], { mode: "TRAIN", reference: "16347" });
  });
  test.afterAll(async () => {
    await db.query(`DELETE FROM journeys WHERE id = ANY($1::uuid[])`, [[ids.out, ids.mid, ids.home].filter(Boolean)]);
    await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[])`, [[ids.a, ids.b].filter(Boolean)]);
    await db.query(`DELETE FROM venues WHERE id = ANY($1::uuid[])`, [[ids.north, ids.south].filter(Boolean)]);
    await db.end();
  });

  test("on a phone: the answer, then programmes, trips and drivers in time order", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("pa"), viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto(`/calendar?view=day&date=${DAY}`);
    const main = page.getByRole("main");
    await expect(main.getByText("No clashes. The day works.")).toBeVisible();
    await expect(main.getByText("Hour by hour")).toBeHidden();
    const text = (await main.innerText()).replace(/\s+/g, " ");
    const order = ["08:30", "Guest house → Day north", "Suresh", `E2E day first ${run}`, "No driver yet", `E2E day second ${run}`, "Day south → Kochi", "Train 16347"].map((s) => text.indexOf(s, text.indexOf("08:30"))); // in the list: the driver is also named in "who goes along" above it
    expect(order.every((at) => at >= 0), String(order)).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    await expect(main).toContainText("Pickup 08:30 · Guest house, gate 2");
    await expect(main).toContainText("Not confirmed");
    const call = main.getByRole("link", { name: "Call driver: Suresh" });
    await expect(call).toHaveAttribute("href", "tel:+919000000002");
    expect((await call.boundingBox())!.height).toBeGreaterThanOrEqual(44); // a finger, not a mouse
    await expect(main).not.toContainText("90000"); // the number itself is not on the screen
    await expect(main.getByRole("link", { name: /Call driver/ })).toHaveCount(1);
    await ctx.close();
  });

  test("day by day with the arrows; today is one tap away; an empty day says so", async ({ page }) => {
    await page.goto(`/calendar?view=day&date=${DAY}`);
    await expect(page.getByRole("main").getByText("Hour by hour")).toBeVisible(); // there is room beside it
    await page.getByRole("link", { name: "Next day" }).click();
    await expect(page).toHaveURL(new RegExp(`date=${EMPTY}`));
    await expect(page.getByRole("main").getByText("Nothing scheduled.")).toBeVisible();
    await page.getByRole("main").getByRole("link", { name: "Today", exact: true }).click();
    await expect(page).not.toHaveURL(new RegExp(EMPTY));
    await expect(page.getByRole("main").getByRole("link", { name: "Today", exact: true })).toHaveCount(0);
  });

  test("a trip that arrives after the first programme starts is a clash, not a green day", async ({ page }) => {
    await db.query(`UPDATE journey_segments SET "arriveAt" = $2 WHERE "journeyId" = $1`, [ids.out, utc("10:45")]);
    try {
      await page.goto(`/calendar?view=day&date=${DAY}`);
      const main = page.getByRole("main");
      await expect(main.getByText("No clashes. The day works.")).toHaveCount(0);
      await expect(main.locator("summary").filter({ hasText: "1 clash" })).toBeVisible();
      await expect(main.locator("summary").getByText(`Arrives late at “E2E day first ${run}” (10:45)`)).toBeVisible();
    } finally {
      await db.query(`UPDATE journey_segments SET "arriveAt" = $2 WHERE "journeyId" = $1`, [ids.out, utc("09:30")]);
    }
  });

  test("a day with only a trip: shown on Schedule and Travel, with the day it arrives", async ({ page }) => {
    const only = await trip("Kochi", "Delhi", "21:00", new Date(Date.parse(utc("21:00")) + 8 * 3_600_000), [null, null], { mode: "TRAIN", reference: "12625" });
    await db.query(`UPDATE journeys SET "plannedDeparture" = "plannedDeparture" + interval '1 day', "plannedArrival" = "plannedArrival" + interval '1 day' WHERE id = $1`, [only]);
    await db.query(`UPDATE journey_segments SET "departAt" = "departAt" + interval '1 day', "arriveAt" = "arriveAt" + interval '1 day' WHERE "journeyId" = $1`, [only]);
    try {
      for (const path of [`/calendar?view=day&date=${EMPTY}`, `/travel?date=${EMPTY}`]) {
        await page.goto(path);
        const row = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Kochi → Delhi", exact: true }) }).filter({ hasText: "Train 12625" }).first();
        await expect(row).toContainText("21:00");
        await expect(row).toContainText("18 Jun"); // the morning after
      }
    } finally {
      await db.query(`DELETE FROM journeys WHERE id = $1`, [only]);
    }
  });

  test("a driver without a name can still be called", async ({ page }) => {
    await db.query(`UPDATE journey_segments SET "driverName" = NULL, "pickupStatus" = 'NOT_NEEDED' WHERE "journeyId" = $1`, [ids.out]);
    try {
      await page.goto(`/calendar?view=day&date=${DAY}`);
      const main = page.getByRole("main");
      await expect(main.getByRole("link", { name: "Call driver", exact: true })).toHaveAttribute("href", "tel:+919000000002");
      await expect(main.getByText("No driver yet")).toHaveCount(1); // only the car that really has none
    } finally {
      await db.query(`UPDATE journey_segments SET "driverName" = 'Suresh', "pickupStatus" = 'CONFIRMED' WHERE "journeyId" = $1`, [ids.out]);
    }
  });

  test("a clash says what is wrong without a tap, and what to do with one; also in Malayalam", async ({ page, context }) => {
    await db.query(`UPDATE programmes SET "officialEnd" = $2 WHERE id = $1`, [ids.a, utc("12:30")]);
    try {
      await page.goto(`/calendar?view=day&date=${DAY}`);
      const state = page.getByRole("main").locator("summary").filter({ hasText: "1 clash" });
      const title = page.getByRole("main").locator("summary").getByText(`Can't reach “E2E day second ${run}” on time`);
      await expect(state).toBeVisible();
      await expect(title).toBeVisible();
      const advice = page.getByRole("main").getByText(/Travel takes 2 h/).first();
      await expect(advice).toBeHidden();
      await title.click();
      await expect(advice).toBeVisible();
      await context.addCookies([{ name: "es-lang", value: "ml", url: process.env.E2E_BASE_URL! }]);
      await page.reload();
      await expect(page.getByRole("link", { name: "ഡ്രൈവറെ വിളിക്കുക: Suresh" })).toBeVisible();
      await expect(page.getByRole("main")).toContainText("ഡ്രൈവറെ ചേർത്തിട്ടില്ല");
    } finally {
      await db.query(`UPDATE programmes SET "officialEnd" = $2 WHERE id = $1`, [ids.a, utc("11:00")]);
    }
  });
});
