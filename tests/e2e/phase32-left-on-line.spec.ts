import { expect, test, type Page } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage } from "./helpers";
import { work } from "./telegram";

// The owner's wish of 27 Dec 2026 (DECISIONS 103): once "left" is marked, the day's line says when they
// left in place of when to leave, and the green mark is on the way there, also from home to the first
// programme of the day.

const tag = Math.random().toString(36).slice(2, 8);
const name = (x: string) => `E2E T32 ${x} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[] = []) => String((await row(sql, p))[0].id);
const NOW = `(now() AT TIME ZONE 'UTC')`;
test.use({ actionTimeout: 20_000 });
test.afterAll(async () => {
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T32 %'`);
  await row(`DELETE FROM "places" WHERE "name" LIKE 'E2E T32 %'`);
});
const early = () => {
  const minute = Math.floor(((Date.now() / 60_000 + 330) % 1440 + 1440) % 1440);
  return minute < 100 || minute > 1200;
};
/** Nothing else of today; the way back puts it as it was. */
async function alone() {
  const others = await row(`SELECT "id", "status" FROM "programmes" WHERE "status" IN ('planned', 'attended') AND "startsAt" BETWEEN ${NOW} - interval '1 day' AND ${NOW} + interval '1 day'`);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = ANY($1::uuid[])`, [others.map((x) => x.id)]);
  return async () => {
    for (const x of others) await row(`UPDATE "programmes" SET "status" = $2 WHERE "id" = $1::uuid`, [x.id, x.status]);
  };
}
const place = (x: string, lat: number, lng: number) => id(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING "id"`, [name(x), lat, lng]);
const at = (x: string, from: number, to: number, placeId: string) => id(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, ${NOW} + $2 * interval '1 minute', ${NOW} + $3 * interval '1 minute', $4::uuid, now()) RETURNING "id"`, [name(x), from, to, placeId]);
/** "Left from there", typed on the programme's own page. */
async function typeOver(page: Page, p: string, over: string) {
  await page.goto(`/programmes/${p}?tab=travel`);
  await page.getByRole("button", { name: "Give the time or correct it" }).click();
  const sheet = page.getByRole("dialog", { name: "When was it?" });
  await sheet.getByLabel("Left from there").fill(over);
  await sheet.getByRole("button", { name: "OK", exact: true }).click();
  await expect(sheet).toHaveCount(0);
}
const clock = (add: number) => new Date(Date.now() + (330 + add) * 60_000).toISOString().slice(11, 16);

test("\"left from there\" is leaving for the next one: the line, the question, corrected and taken back", async ({ browser }) => {
  test.setTimeout(300_000);
  test.skip(early(), "too close to midnight for two programmes on one day");
  await row(`UPDATE "user" SET "alertLabel" = 'pa', "locale" = 'en' WHERE "username" = $1`, [login("one").username]);
  const back = await alone();
  try {
    const a = await at("committee", -30, 20, await place("a", 8.65, 76.9));
    const b = await at("opening", 38, 98, await place("b", 8.62, 76.88));
    await row(`INSERT INTO "trips" ("id","programmeId","departedAt","arrivedAt","updatedAt") VALUES (gen_random_uuid(), $1::uuid, ${NOW} - interval '70 minutes', ${NOW} - interval '25 minutes', now())`, [a]);
    work([{ do: "refresh" }]);
    const asks = async () => (await row(`SELECT "state" FROM "alerts" WHERE "programmeId" = $1::uuid AND "kind" = 'leftYet' ORDER BY "createdAt"`, [b])).map((x) => x.state);
    const left = async () => (await row(`SELECT to_char("departedAt" + interval '330 minutes', 'HH24:MI') AS "at" FROM "trips" WHERE "programmeId" = $1::uuid`, [b]))[0]?.at ?? null;
    expect(await left()).toBeNull();
    expect(await asks()).toEqual(["open"]);

    const page = await signedInPage(browser, "one");
    const errors = noConsoleErrors(page);
    const type = (over: string) => typeOver(page, a, over);
    const first = clock(-1);
    await type(first);
    await expect.poll(left).toBe(first);
    expect(await asks()).toEqual(["answered"]);
    await page.goto("/?tab=day");
    const way = page.locator(".tl-way.is-left:visible", { hasText: "Left at" });
    await expect(way.last()).toBeVisible();
    await expect(page.locator(".timeline:visible")).not.toContainText("Leave at");
    // Nobody is asked again.
    work([{ do: "refresh" }]);
    expect((await asks()).filter((x) => x === "open")).toEqual([]);

    // Corrected: the next one follows. Taken back: so is this.
    // The worker has "arrived?" ready for later meanwhile.
    expect(await row(`SELECT 1 FROM "alerts" WHERE "programmeId" = $1::uuid AND "kind" = 'arrivedYet' AND "state" = 'open'`, [b])).toHaveLength(1);
    const c = clock(-5);
    await type(c);
    await expect.poll(left).toBe(c);
    await type("");
    await expect.poll(left).toBeNull();
    // "Ready to leave?" comes back, and "arrived?" does not stand in its way.
    work([{ do: "refresh" }]);
    expect((await asks()).filter((x) => x === "open")).toEqual(["open"]);
    expect(await row(`SELECT 1 FROM "alerts" WHERE "programmeId" = $1::uuid AND "kind" = 'arrivedYet' AND "state" = 'open'`, [b])).toHaveLength(0);
    // Corrected once the next one is over, with nobody saying "arrived": the mark is not lost.
    await type(first);
    await expect.poll(left).toBe(first);
    await row(`UPDATE "programmes" SET "startsAt" = ${NOW} - interval '1 minute', "endsAt" = ${NOW} - interval '30 seconds' WHERE "id" = $1::uuid`, [b]);
    await type(c);
    await expect.poll(left).toBe(c);
    await row(`UPDATE "programmes" SET "startsAt" = ${NOW} + interval '38 minutes', "endsAt" = ${NOW} + interval '98 minutes' WHERE "id" = $1::uuid`, [b]);
    await type("");
    await expect.poll(left).toBeNull();
    await page.goto("/?tab=day");
    await expect(page.locator(".timeline:visible")).toContainText("Leave at");
    errors();
  } finally {
    await back();
  }
});

test("leaving a long sitting is leaving for the one after it, not for one inside it", async ({ browser }) => {
  test.setTimeout(240_000);
  test.skip(early(), "too close to midnight for three programmes on one day");
  const back = await alone();
  try {
    const s = await at("sitting", -90, 5, await place("s", 8.65, 76.9));
    const inside = await at("inside", -60, -30, await place("i", 8.64, 76.9));
    const after = await at("after", 40, 90, await place("e", 8.62, 76.88));
    const page = await signedInPage(browser, "one");
    await typeOver(page, s, clock(-1));
    const left = (p: string) => row(`SELECT 1 FROM "trips" WHERE "programmeId" = $1::uuid AND "departedAt" IS NOT NULL`, [p]);
    await expect.poll(() => left(after)).toHaveLength(1);
    expect(await left(inside)).toHaveLength(0);
  } finally {
    await back();
  }
});

test("\"left from there\" hours before the next one is not leaving for it, and the line still says it", async ({ browser }) => {
  test.setTimeout(240_000);
  test.skip(early(), "too close to midnight for two programmes on one day");
  const back = await alone();
  try {
    const a = await at("morning", -60, -10, await place("c", 8.65, 76.9));
    const b = await at("evening", 200, 230, await place("d", 8.62, 76.88));
    const page = await signedInPage(browser, "one");
    await typeOver(page, a, clock(-2));
    await expect.poll(async () => (await row(`SELECT "overAt" FROM "programmes" WHERE "id" = $1::uuid`, [a]))[0].overAt).not.toBeNull();
    expect(await row(`SELECT 1 FROM "trips" WHERE "programmeId" = $1::uuid AND "departedAt" IS NOT NULL`, [b])).toHaveLength(0);
    await page.goto("/?tab=day");
    const way = page.locator(".tl-way:visible").last();
    await expect(way).toContainText("Left from there at");
    await expect(way).toContainText("Leave at");
  } finally {
    await back();
  }
});

test("left is marked: the line says so and the green mark is on the way to the first programme", async ({ browser }) => {
  test.setTimeout(240_000);
  const minute = Math.floor(((Date.now() / 60_000 + 330) % 1440 + 1440) % 1440);
  test.skip(minute < 30 || minute > 1300, "too close to midnight for two programmes on one day");
  // Nothing else of today, nor of the evening before that goes on past midnight, so that the places on the line are known. The rows are put back.
  const others = await row(`SELECT "id", "status" FROM "programmes" WHERE "status" IN ('planned', 'attended') AND greatest("startsAt", "endsAt") + interval '330 minutes' >= date_trunc('day', ${NOW} + interval '330 minutes') AND "startsAt" + interval '330 minutes' < date_trunc('day', ${NOW} + interval '330 minutes') + interval '1 day'`);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = ANY($1::uuid[])`, [others.map((x) => x.id)]);
  const add = (x: string, from: number, to: number) => id(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, ${NOW} + $2 * interval '1 minute', ${NOW} + $3 * interval '1 minute', now()) RETURNING "id"`, [name(x), from, to]);
  try {
    const first = await add("first", 20, 60);
    await add("second", 100, 140);
    const page = await signedInPage(browser, "one");
    const errors = noConsoleErrors(page);
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    const mark = page.locator(".tl-now:visible");
    const middle = async (sel: ReturnType<typeof page.locator>) => {
      const b = (await sel.boundingBox())!;
      return b.y + b.height / 2;
    };
    const item = page.locator(".tl-item:visible", { hasText: name("first") });
    const way = page.locator(".tl-way.is-left:visible");

    await page.goto("/?tab=day");
    await expect(item).toBeVisible();
    await expect(way).toHaveCount(0);
    await expect(mark.locator(".tl-here")).toHaveCount(0);

    await row(`INSERT INTO "trips" ("id","programmeId","departedAt","updatedAt") VALUES (gen_random_uuid(), $1::uuid, date_trunc('minute', ${NOW} - interval '20 minutes'), now())`, [first]);
    const left = String((await row(`SELECT to_char("departedAt" + interval '330 minutes', 'FMHH12:MI AM') AS "at" FROM "trips" WHERE "programmeId" = $1::uuid`, [first]))[0].at);
    for (const [path, width] of [["/?tab=day", 360], [`/calendar/${today}`, 360], ["/?tab=day", 1280], [`/calendar/${today}`, 1280]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      await expect(way).toHaveCount(1);
      await expect(way).toContainText(`Left at ${left}`);
      await expect(way).not.toContainText("Leave at");
      await expect(mark).toHaveAttribute("data-at", "way");
      const here = mark.locator(".tl-here");
      // Below the row of the way, above the programme; the green line begins at the row of the way.
      await expect.poll(async () => (await middle(here)) > (await middle(way)) && (await middle(here)) < (await middle(item))).toBe(true);
      expect(Math.abs((await mark.locator(".tl-done").boundingBox())!.y - (await middle(way)))).toBeLessThan(3);
      expect(await here.evaluate((e) => getComputedStyle(e, "::before").animationName)).toBe("tl-ring");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }

    // A train home in the evening hangs on the same trip: this way is still by road, and the row says so.
    const leg = await id(`INSERT INTO "trip_legs" ("id","position","tripId","mode","carrier","fromText","toText","departsAt","arrivesAt","updatedAt") SELECT gen_random_uuid(), 1, "id", 'train', 'E2E T32', 'Kollam', 'Ernakulam', ${NOW} + interval '3 hours', ${NOW} + interval '5 hours', now() FROM "trips" WHERE "programmeId" = $1::uuid RETURNING "id"`, [first]);
    await page.reload();
    await expect(way).toContainText(`Left at ${left}`);
    await expect(mark).toHaveAttribute("data-at", "way");
    await row(`DELETE FROM "trip_legs" WHERE "id" = $1::uuid`, [leg]);

    // They are there: the mark stands at the programme, and the row says both times.
    await row(`UPDATE "trips" SET "arrivedAt" = date_trunc('minute', ${NOW} - interval '1 minute') WHERE "programmeId" = $1::uuid`, [first]);
    await page.reload();
    await expect(way).toContainText(/Left at .* · arrived at /);
    await expect(mark).toHaveAttribute("data-at", "on");
    await expect.poll(async () => Math.abs((await middle(mark.locator(".tl-here"))) - (await middle(item)))).toBeLessThan(3);
    errors();
  } finally {
    for (const x of others) await row(`UPDATE "programmes" SET "status" = $2 WHERE "id" = $1::uuid`, [x.id, x.status]);
  }
});
