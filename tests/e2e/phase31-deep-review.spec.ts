import { expect, test, type Page } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage } from "./helpers";
import { work } from "./telegram";

// Faults found by the deep review of updates 5 to 8 (27 Dec 2026), each on the page or in the worker.

const tag = Math.random().toString(36).slice(2, 8);
const name = (s: string) => `E2E T31 ${s} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[]) => String((await row(sql, p))[0].id);
const M = "2027-07"; // Far from the days other tests use.
const day = (d: number) => `${M}-${String(d).padStart(2, "0")}`;
const place = (n: string, lat: number, lng: number) => id(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING "id"`, [name(n), lat, lng]);
/** Times in IST. */
const add = (n: string, from: string, to: string, placeId: string | null, kind = "official") =>
  id(`INSERT INTO "programmes" ("id","kind","title","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3::timestamp - interval '330 minutes', $4::timestamp - interval '330 minutes', $5::uuid, now()) RETURNING "id"`, [kind, name(n), from, to, placeId]);
/** So many minutes from now. */
const soon = (n: string, from: number, to: number, placeId: string | null) =>
  id(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, (now() AT TIME ZONE 'UTC') + $2 * interval '1 minute', (now() AT TIME ZONE 'UTC') + $3 * interval '1 minute', $4::uuid, now()) RETURNING "id"`, [name(n), from, to, placeId]);
const trip = (p: string, more = "", values = "") => id(`INSERT INTO "trips" ("id","programmeId","updatedAt"${more}) VALUES (gen_random_uuid(), $1::uuid, now()${values}) RETURNING "id"`, [p]);
const marks = async (p: string) => (await row(`SELECT p."endsAt", p."endSaid", p."status", p."overAt", t."departedAt", t."arrivedAt" FROM "programmes" p LEFT JOIN "trips" t ON t."programmeId" = p."id" WHERE p."id" = $1::uuid`, [p]))[0];
const wide = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
const ist = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

test.use({ actionTimeout: 20_000 });
const clean = async () => {
  await row(`DELETE FROM "trip_legs" WHERE "carrier" = 'AI 731'`);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T31 %'`);
  await row(`DELETE FROM "places" WHERE "name" LIKE 'E2E T31 %'`);
};
const quietToday = () => row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "status" IN ('planned', 'attended') AND "title" LIKE 'E2E %' AND "startsAt" BETWEEN (now() AT TIME ZONE 'UTC') - interval '1 day' AND (now() AT TIME ZONE 'UTC') + interval '2 days'`);
test.beforeAll(async () => {
  await clean();
  await row(`UPDATE "user" SET "alertLabel" = 'pa', "locale" = 'en' WHERE "username" = $1`, [login("one").username]);
});
test.afterAll(clean);

test("\"10 more minutes\" on \"left yet?\" leaves a programme that ended hours ago as it was", async ({ browser }) => {
  test.setTimeout(240_000);
  await quietToday();
  const a = await soon("morning", -180, -120, await place("m", 8.89, 76.61));
  await trip(a, `,"arrivedAt"`, `, (now() AT TIME ZONE 'UTC') - interval '180 minutes'`);
  const b = await soon("later", 20, 80, await place("l", 8.9, 76.62));
  work([{ do: "refresh" }]);
  const before = await marks(a);
  const page = await signedInPage(browser, "one");
  await page.goto("/?tab=answers");
  await page.locator(`[data-alert]:visible`, { hasText: name("later") }).first().getByRole("button", { name: "Later" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "10 min", exact: true }).click();
  await expect.poll(async () => (await row(`SELECT count(*)::int AS n FROM "alerts" WHERE "programmeId" = $1::uuid`, [b]))[0].n).toBe(2);
  expect((await marks(a)).endsAt).toEqual(before.endsAt);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'programme.longer'`, [a])).toHaveLength(0);
});

test("a flight of the day answers \"too far by car\" for its first programme", async ({ browser }) => {
  test.setTimeout(240_000);
  // The start of the day is this office in Kerala, whatever the test database has as home.
  const kerala = await place("home", 9.0, 76.6);
  const delhi = await place("delhi", 28.6172, 77.2082);
  const first = await add("meeting", `${day(6)} 11:00`, `${day(6)} 12:00`, delhi);
  await trip(first, `,"fromPlaceId"`, `, '${kerala}'`);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/calendar/${day(6)}`);
  const body = page.locator(".day-body");
  await expect(body).toContainText("Too far by car");
  // On another programme of the day, then on none.
  const second = await add("sitting", `${day(6)} 14:00`, `${day(6)} 18:00`, delhi);
  const other = await trip(second);
  await row(`INSERT INTO "trip_legs" ("id","position","tripId","mode","carrier","fromText","toText","departsAt","arrivesAt","updatedAt") VALUES (gen_random_uuid(), 1, $1::uuid, 'flight', 'AI 731', 'Kochi', 'Delhi', $2::timestamp - interval '330 minutes', $3::timestamp - interval '330 minutes', now())`, [other, `${day(6)} 05:30`, `${day(6)} 08:30`]);
  for (const on of [other, null]) {
    await row(`UPDATE "trip_legs" SET "tripId" = $1::uuid WHERE "carrier" = 'AI 731'`, [on]);
    await page.goto(`/calendar/${day(6)}`);
    await expect(page.locator(`a[href="/programmes/${first}"]:visible`)).toBeVisible();
    await expect(body).not.toContainText("Too far by car");
    await page.goto(`/programmes/${first}?tab=travel`);
    await expect(page.locator(".trip:visible")).toBeVisible();
    await expect(page.locator(".trip:visible")).not.toContainText("Too far by car");
  }
  // One that lands after it is no answer.
  await row(`UPDATE "trip_legs" SET "arrivesAt" = "arrivesAt" + interval '4 hours' WHERE "carrier" = 'AI 731'`);
  await page.goto(`/calendar/${day(6)}`);
  await expect(body).toContainText("Too far by car");
  await row(`UPDATE "trip_legs" SET "arrivesAt" = "arrivesAt" - interval '4 hours' WHERE "carrier" = 'AI 731'`);
  // A flight to somewhere else is none either.
  await row(`UPDATE "trip_legs" SET "toText" = 'Chennai' WHERE "carrier" = 'AI 731'`);
  await page.goto(`/calendar/${day(6)}`);
  await expect(body).toContainText("Too far by car");
  // Of a private programme: neither "too far" nor how they come is said.
  await row(`UPDATE "trip_legs" SET "toText" = 'Delhi', "tripId" = $1::uuid WHERE "carrier" = 'AI 731'`, [other]);
  await row(`UPDATE "programmes" SET "kind" = 'private' WHERE "id" = $1::uuid`, [second]);
  await page.goto(`/calendar/${day(6)}`);
  await expect(page.locator(`a[href="/programmes/${first}"]:visible`)).toBeVisible();
  await expect(body).not.toContainText("Too far by car");
  await expect(body).not.toContainText("AI 731");
  errors();
});

test("\"so many minutes are enough\" can be taken back on its own page when nothing follows any more", async ({ browser }) => {
  test.setTimeout(240_000);
  const a = await add("short", `${day(8)} 10:00`, `${day(8)} 10:40`, await place("s", 9.0, 76.6));
  await row(`UPDATE "programmes" SET "endSaid" = true WHERE "id" = $1::uuid`, [a]);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/programmes/${a}`);
  const chip = page.locator(".said-mark:visible");
  await expect(chip).toContainText("40 min");
  await wide(page);
  await chip.click();
  await page.getByRole("alertdialog", { name: "Said by the office" }).getByRole("button", { name: "Count an hour again" }).dblclick();
  await expect.poll(async () => (await marks(a)).endSaid).toBe(false);
  await expect(chip).toHaveCount(0);
  expect((await row(`SELECT to_char("endsAt" + interval '330 minutes', 'HH24:MI') AS e FROM "programmes" WHERE "id" = $1::uuid`, [a]))[0].e).toBe("11:00");
  errors();
});

test("moved to another day, \"left\" and \"arrived\" of the old day go; on the same day they stay", async ({ browser }) => {
  test.setTimeout(240_000);
  await quietToday();
  const p = await soon("moved", -20, 40, await place("mv", 8.89, 76.61));
  await trip(p, `,"departedAt","arrivedAt"`, `, (now() AT TIME ZONE 'UTC') - interval '40 minutes', (now() AT TIME ZONE 'UTC') - interval '20 minutes'`);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  const save = async () => {
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const ask = page.getByRole("alertdialog");
    await Promise.race([page.waitForURL(new RegExp(`/programmes/${p}$`)), ask.waitFor().then(() => ask.getByRole("button", { name: /anyway/i }).click())]);
    await page.waitForURL(new RegExp(`/programmes/${p}$`));
  };
  await page.goto(`/programmes/${p}/edit`);
  await page.locator("#title").fill(name("moved on"));
  await save();
  expect((await marks(p)).arrivedAt).not.toBeNull();
  await page.goto(`/programmes/${p}/edit`);
  await page.locator("#date").fill(day(12));
  await save();
  await expect.poll(async () => (await marks(p)).arrivedAt).toBeNull();
  expect((await marks(p)).departedAt).toBeNull();
  // The history says when they were, in words.
  await page.goto(`/programmes/${p}/history`);
  await expect(page.locator("main")).toContainText(/Arrived: .* → –/);
  expect(JSON.stringify((await row(`SELECT "before" FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'programme.update' ORDER BY "createdAt" DESC LIMIT 1`, [p]))[0])).toContain("arrived");
  errors();
});

test("the red mark goes once they are there", async ({ browser }) => {
  test.setTimeout(240_000);
  await quietToday();
  const a = await soon("before", -50, 10, await place("b1", 8.5, 76.95));
  const b = await soon("reached", 5, 65, await place("b2", 9.3, 76.6));
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.goto(`/calendar/${ist()}`);
  await expect(page.locator(`a[href="/programmes/${a}"]:visible`)).toBeVisible();
  await expect(page.locator(".clash-mark:visible")).toHaveCount(1);
  await trip(b, `,"arrivedAt"`, `, now() AT TIME ZONE 'UTC'`);
  for (const path of [`/calendar/${ist()}`, "/?tab=today"]) {
    await page.goto(path);
    await expect(page.locator(`a[href="/programmes/${b}"]:visible`).first()).toBeVisible();
    await expect(page.locator(".clash-mark:visible")).toHaveCount(0);
  }
  errors();
});

test("from midnight's programme to the one just after it the road counts, not the way from home", async () => {
  test.setTimeout(240_000);
  // Left in time for one five minutes away; the office (or home) is hours away.
  const a = await add("near one", `${day(24)} 17:50`, `${day(24)} 23:50`, await place("e1", 10.52, 76.21));
  await trip(a, `,"arrivedAt"`, `, '${day(24)} 12:20'::timestamp`);
  await row(`UPDATE "programmes" SET "overAt" = '${day(24)} 18:20'::timestamp WHERE "id" = $1::uuid`, [a]);
  const b = await add("near two", `${day(25)} 00:30`, `${day(25)} 01:30`, await place("e2", 10.53, 76.22));
  await trip(b, `,"fromPlaceId"`, `, '${await place("far home", 8.5, 76.95)}'`);
  const late = async () => (await row(`SELECT 1 FROM "alerts" WHERE "kind" = 'runningLate' AND "programmeId" = $1::uuid`, [b])).length;
  for (const at of [`${day(24)}T18:21:00Z`, `${day(24)}T18:35:00Z`]) work([{ do: "refresh", at }]);
  expect(await late()).toBe(0);
  // Let go at 00:28 instead: late, although it began before six and twelve is over.
  await row(`UPDATE "programmes" SET "overAt" = '${day(24)} 18:58'::timestamp WHERE "id" = $1::uuid`, [a]);
  work([{ do: "refresh", at: `${day(24)}T18:58:30Z` }]);
  expect(await late()).toBe(1);
});

test("one that went on past midnight is not where the next morning starts", async ({ browser }) => {
  test.setTimeout(240_000);
  await add("late evening", `${day(27)} 23:00`, `${day(28)} 00:11`, await place("w1", 9.98, 76.28));
  const p = await add("next morning", `${day(28)} 09:00`, `${day(28)} 10:00`, await place("w2", 8.89, 76.61));
  const page = await signedInPage(browser, "one");
  await page.goto(`/programmes/${p}?tab=travel`);
  await expect(page.locator(".trip:visible")).toBeVisible();
  await expect(page.locator(".trip:visible")).not.toContainText(name("late evening"));
});

test("a stretched end is not made longer again by coming late", async () => {
  test.setTimeout(240_000);
  const a = await add("stretched", `${day(15)} 10:00`, `${day(15)} 11:30`, await place("st1", 8.89, 76.61));
  await trip(a, `,"arrivedAt"`, `, '${day(15)} 05:00'::timestamp`); // 10:30
  const b = await add("after it", `${day(15)} 12:00`, `${day(15)} 13:00`, await place("st2", 8.95, 76.65));
  await trip(b, `,"ownMinutes"`, `, 20`);
  work([{ do: "refresh", at: `${day(15)}T05:31:00Z` }]);
  expect(await row(`SELECT 1 FROM "alerts" WHERE "kind" = 'runningLate' AND "programmeId" = $1::uuid`, [b])).toHaveLength(0);
});

test("left from the sitting the evening before: the flight home still says when to leave", async () => {
  test.setTimeout(240_000);
  const p = await add("last sitting", `${day(17)} 11:00`, `${day(17)} 18:00`, await place("fl", 28.6172, 77.2082), "parliament");
  await row(`UPDATE "programmes" SET "overAt" = '${day(17)} 12:35'::timestamp WHERE "id" = $1::uuid`, [p]);
  const leg = await id(`INSERT INTO "trip_legs" ("id","position","tripId","mode","carrier","fromText","toText","departsAt","arrivesAt","createdAt","updatedAt") VALUES (gen_random_uuid(), 1, $1::uuid, 'flight', 'AI 731', 'Delhi', 'Kochi', '${day(18)} 05:00'::timestamp, '${day(18)} 08:10'::timestamp, now(), now()) RETURNING "id"`, [await trip(p)]);
  work([{ do: "refresh", at: `${day(18)}T03:30:00Z` }]);
  const leaves = async () => (await row(`SELECT 1 FROM "alerts" WHERE "key" LIKE $1`, [`journeyNow:leave:${leg}:%`])).length;
  expect(await leaves()).toBe(1);
  await row(`DELETE FROM "trip_legs" WHERE "id" = $1::uuid`, [leg]);
});

test("running late goes on over midnight", async () => {
  test.setTimeout(240_000);
  // Twelve o'clock between the two: begun 23:00 and left at 23:58, 60 minutes on the way to one at 00:30.
  const a = await add("night one", `${day(20)} 23:00`, `${day(20)} 23:59`, await place("n1", 8.89, 76.61));
  await trip(a, `,"arrivedAt"`, `, '${day(20)} 17:30'::timestamp`);
  await row(`UPDATE "programmes" SET "overAt" = '${day(20)} 18:28'::timestamp WHERE "id" = $1::uuid`, [a]);
  const b = await add("night two", `${day(21)} 00:30`, `${day(21)} 01:30`, await place("n2", 8.95, 76.65));
  await trip(b, `,"ownMinutes","departedAt"`, `, 60, '${day(20)} 18:29'::timestamp`);
  const late = async () => (await row(`SELECT "programmeId", "key" FROM "alerts" WHERE "kind" = 'runningLate' AND "programmeId" = $1::uuid`, [b])).length;
  work([{ do: "refresh", at: `${day(20)}T18:29:30Z` }]);
  expect(await late()).toBe(1);
  // After twelve it is the same message, not a second one.
  work([{ do: "refresh", at: `${day(20)}T18:35:00Z` }]);
  expect(await late()).toBe(1);
  expect((await row(`SELECT "state" FROM "alerts" WHERE "kind" = 'runningLate' AND "programmeId" = $1::uuid`, [b]))[0].state).toBe("open");
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND "sendFrom" > now() + interval '30 days'`);
});
