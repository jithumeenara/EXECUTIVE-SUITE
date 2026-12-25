import { randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage } from "./helpers";
import { buttons, clearSent, sent, work } from "./telegram";

// Phase 10 (REBUILD.md 8, works on the way): one message in the morning of a day of travel with our
// works close to the way, nearest first, and the lists on the programme and the day. All places lie in
// the open sea west of Kerala, on a free day far ahead, so nothing of other tests is near.

const tag = Math.random().toString(36).slice(2, 8);
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[] = []) => String((await row(sql, p))[0].id);
const ist = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + n * 86_400_000));
const TOKEN = `123456789:${"A".repeat(35)}`;
const CHAT = randomInt(1_000_000, 9_000_000) * 1000 + 1;
const name = (x: string) => `E2E Way ${tag} ${x}`;
const LNG = 70 + Math.random() * 1.5;
/** km to the east of the way, which runs north. */
const east = (km: number) => LNG + km / (111.32 * Math.cos((10.2 * Math.PI) / 180));

let day = "";
let quiet = "";
let cat = "";
const works: Record<string, string> = {};

async function addWork(x: string, lat: number, lng: number, more: { mark?: string; removed?: boolean; spent?: number } = {}) {
  works[x] = await id(
    `INSERT INTO "works" ("id","categoryId","name","fy","since","sanctioned","spent","latitude","longitude","removedAt","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, 2026, '2026-04-01', 50000000, $3, $4, $5, CASE WHEN $6 THEN now() END, now()) RETURNING "id"`,
    [cat, name(x), more.spent ?? 0, lat, lng, more.removed ?? false],
  );
  const stage = (await row(`SELECT "id" FROM "work_stages" WHERE "active" AND "mark" = $1 LIMIT 1`, [more.mark ?? "started"]))[0];
  await row(`INSERT INTO "work_moves" ("id","workId","stageId","onDay") VALUES (gen_random_uuid(), $1::uuid, $2::uuid, '2026-06-01')`, [works[x], stage.id]);
}
async function programme(x: string, on: string, hhmm: string, lat: number, lng: number, kind = "official") {
  const place = await id(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING "id"`, [name(`${x} place`), lat, lng]);
  return id(
    `INSERT INTO "programmes" ("id","title","kind","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3::timestamptz AT TIME ZONE 'UTC', ($3::timestamptz + interval '1 hour') AT TIME ZONE 'UTC', $4::uuid, now()) RETURNING "id"`,
    [name(x), kind, `${on}T${hhmm}:00+05:30`, place],
  );
}
const alerts = () => row(`SELECT * FROM "alerts" WHERE "key" = $1`, [`onTheWay:${day}`]);
const at = (hhmm: string, on = day) => `${on}T${hhmm}:00+05:30`;
/** One round of the worker with only the message of this day open. */
async function round(hhmm: string) {
  work([{ do: "refresh", at: at(hhmm) }]);
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND "key" <> $1`, [`onTheWay:${day}`]);
  work([{ do: "jobs", at: at(hhmm) }]);
}
const facts = async () => (await alerts())[0].facts as Record<string, unknown>;
/** Messages about the way only: a file that waits long has its own message. */
const mine = (chat: number) => sent(chat).filter((m) => String(m.text).includes("on today's way"));

test.use({ actionTimeout: 20_000 });

test.beforeAll(async () => {
  clearSent();
  // Works of a run that was stopped halfway.
  await row(`UPDATE "works" SET "removedAt" = now() WHERE "name" LIKE 'E2E Way %' AND "removedAt" IS NULL`);
  // Nine free days in a row: the three before each day count too.
  // A day of an earlier run has had its one message already (its key is kept), so it is not used again.
  let n = 400 + randomInt(1500);
  while (
    (await row(`SELECT 1 FROM "programmes" WHERE "startsAt" BETWEEN $1::date AND $2::date`, [ist(n - 6), ist(n + 8)])).length ||
    (await row(`SELECT 1 FROM "alerts" WHERE "key" IN ($1, $2)`, [`onTheWay:${ist(n)}`, `onTheWay:${ist(n + 6)}`])).length
  )
    n += 5;
  day = ist(n);
  quiet = ist(n + 6);
  const fund = await id(`INSERT INTO "funds" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [name("fund")]);
  cat = await id(`INSERT INTO "fund_categories" ("id","fundId","name","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, now()) RETURNING "id"`, [fund, name("roads")]);
  // The way runs from 10.0 to 10.4 north, about 44 km.
  await addWork("ten", 10.2, east(10));
  await addWork("three", 10.3, east(3), { spent: 12_500_000 });
  await addWork("done", 10.1, east(1), { mark: "finished" });
  await addWork("removed", 10.1, east(2), { removed: true });
  await addWork("far", 10.2, east(120));
  await programme("first", day, "10:00", 10.0, LNG);
  await programme("last", day, "15:00", 10.4, LNG);
  // A private programme beside the far work: it must not bring that work into the message.
  await programme("secret", day, "18:00", 10.2, east(119), "private");
  await programme("alone", quiet, "10:00", 10.2, LNG);
  await row(`DELETE FROM "telegram_links" WHERE "userId" = (SELECT "id" FROM "user" WHERE "username" = $1)`, [login("one").username]);
  await row(`UPDATE "user" SET "alertLabel" = 'pa', "locale" = 'en', "quietFrom" = NULL, "quietUntil" = NULL WHERE "username" = $1`, [login("one").username]);
  await row(`DELETE FROM "alert_recipients"`);
  await row(`DELETE FROM "system_settings" WHERE "key" IN ('alerts.wayKm','alerts.wayFinished')`);
});

test.afterAll(async () => {
  await row(`DELETE FROM "telegram_links" WHERE "chatId" = $1`, [String(CHAT)]);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE $1`, [`E2E Way ${tag}%`]);
  await row(`UPDATE "works" SET "removedAt" = now() WHERE "name" LIKE $1`, [`E2E Way ${tag}%`]);
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "key" = $1 AND "state" = 'open'`, [`onTheWay:${day}`]);
  await row(`DELETE FROM "system_settings" WHERE "key" IN ('alerts.wayKm','alerts.wayFinished')`);
});

test("one message in the morning, nearest first; nothing private, removed, finished or far; once a day", async ({ browser }) => {
  test.setTimeout(400_000);
  const ga = await signedInPage(browser, "ga");
  await ga.goto("/settings/system");
  await ga.getByLabel("Bot token").fill(TOKEN);
  await ga.getByRole("button", { name: /Save the bot|Change the bot/ }).click();
  await expect(ga.getByText("Bot saved: @es_test_bot")).toBeVisible();
  await row(`INSERT INTO "telegram_links" ("id","userId","chatId","telegramUserId") SELECT gen_random_uuid(), "id", $2, $2 FROM "user" WHERE "username" = $1`, [login("one").username, String(CHAT)]);

  await round("07:30");
  expect(mine(CHAT)).toHaveLength(0);
  await round("08:01");
  expect(mine(CHAT)).toHaveLength(1);
  const m = mine(CHAT)[0];
  const text = String(m.text);
  expect(text.indexOf(name("three"))).toBeGreaterThan(0);
  expect(text.indexOf(name("ten"))).toBeGreaterThan(text.indexOf(name("three")));
  for (const x of ["done", "removed", "far", "secret"]) expect(text, x).not.toContain(name(x));
  expect(text).toContain("3 km");
  expect(text).toContain("10 km");
  expect(text).toMatch(/5,00,000|5 lakh/);
  expect(text).toContain("spent");
  expect(text).not.toMatch(/\bMP\b|\bMLA\b/);
  expect(buttons(m).map((b) => b.url ?? "").filter(Boolean).every((u) => u.endsWith(`/calendar/${day}`))).toBe(true);

  // A second round, two workers at once, and a work added later the same day: nothing new.
  await addWork("later", 10.2, east(5));
  work([{ do: "jobs", at: at("08:02") }, { do: "jobs", at: at("11:00") }]);
  await Promise.all([1, 2].map(async () => work([{ do: "jobs", at: at("11:30") }])));
  expect(mine(CHAT)).toHaveLength(1);
  expect(await alerts()).toHaveLength(1);
});

test("a day at one place sends nothing; a flight is not a way to stop on; the settings count", async ({ browser }) => {
  test.setTimeout(400_000);
  work([{ do: "refresh", at: at("08:01", quiet) }]);
  expect(await row(`SELECT 1 FROM "alerts" WHERE "key" = $1`, [`onTheWay:${quiet}`])).toHaveLength(0);

  const again = async () => {
    await row(`DELETE FROM "alerts" WHERE "key" = $1`, [`onTheWay:${day}`]);
    work([{ do: "refresh", at: at("08:01") }]);
  };
  const ga = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(ga);
  await ga.goto("/settings/alerts");
  const km = ga.getByLabel("Works on the way: how many km from it");
  // The time of the day's schedule has a form of its own on this page.
  const save = ga.locator("form").filter({ has: km }).getByRole("button", { name: "Save", exact: true });
  for (const bad of ["0", "301", "5.5", "-3"]) {
    await km.fill(bad);
    await save.click();
    await expect(ga.getByText("Give a whole number, or leave it empty."), bad).toBeVisible();
    expect(await row(`SELECT 1 FROM "system_settings" WHERE "key" = 'alerts.wayKm'`), bad).toHaveLength(0);
    await ga.reload();
  }
  await km.fill("4");
  await ga.getByLabel("Finished works on the way too").selectOption("1");
  await save.dblclick();
  await expect(ga.getByText("Saved.")).toBeVisible();
  await again();
  const f = await facts();
  expect([f.n0, f.n1, f.n2 ?? null, f.more]).toEqual([name("done"), name("three"), null, 0]);
  await ga.reload();
  await km.fill("");
  await ga.getByLabel("Finished works on the way too").selectOption("");
  await save.click();
  await expect(ga.getByText("Saved.")).toBeVisible();
  clean();

  // The last programme reached by air: works beside the middle of the line are out of reach.
  await row(`UPDATE "system_settings" SET "value" = '4' WHERE "key" = 'alerts.wayKm'`);
  await addWork("under", 10.2, east(1));
  const last = await id(`SELECT "id" FROM "programmes" WHERE "title" = $1`, [name("last")]);
  await again();
  expect(Object.values(await facts())).toContain(name("under"));
  const trip = await id(`INSERT INTO "trips" ("id","programmeId","updatedAt") VALUES (gen_random_uuid(), $1::uuid, now()) RETURNING "id"`, [last]);
  await row(`INSERT INTO "trip_legs" ("id","tripId","position","mode","fromText","toText","departsAt","arrivesAt","updatedAt") VALUES (gen_random_uuid(), $1::uuid, 1, 'flight', 'A', 'B', $2::timestamptz AT TIME ZONE 'UTC', $3::timestamptz AT TIME ZONE 'UTC', now())`, [trip, at("12:00"), at("13:00")]);
  await again();
  expect(await alerts()).toHaveLength(0);
  await row(`DELETE FROM "trips" WHERE "id" = $1::uuid`, [trip]);

  // The same when the flight is the way back of the first programme, or belongs to a private one between.
  const flight = async (p: string, from: string, to: string) => {
    const t = await id(`INSERT INTO "trips" ("id","programmeId","updatedAt") VALUES (gen_random_uuid(), $1::uuid, now()) RETURNING "id"`, [p]);
    await row(`INSERT INTO "trip_legs" ("id","tripId","position","mode","fromText","toText","departsAt","arrivesAt","updatedAt") VALUES (gen_random_uuid(), $1::uuid, 1, 'flight', 'A', 'B', $2::timestamptz AT TIME ZONE 'UTC', $3::timestamptz AT TIME ZONE 'UTC', now())`, [t, at(from), at(to)]);
    return t;
  };
  const back = await flight(await id(`SELECT "id" FROM "programmes" WHERE "title" = $1`, [name("first")]), "11:30", "12:30");
  await again();
  expect(await alerts(), "way back by air").toHaveLength(0);
  await row(`DELETE FROM "trips" WHERE "id" = $1::uuid`, [back]);
  const mid = await programme("mid", day, "13:00", 10.2, east(119), "private");
  await flight(mid, "11:30", "12:30");
  await again();
  expect(await alerts(), "a private programme reached by air").toHaveLength(0);
  await row(`DELETE FROM "programmes" WHERE "id" = $1::uuid`, [mid]);
  await row(`UPDATE "system_settings" SET "value" = '' WHERE "key" = 'alerts.wayKm'`);
  await again();
  expect(await alerts()).toHaveLength(1);
});

test("drivers hear of the way only when they drive that day; before eight nothing is made", async () => {
  const person = (x: string) => id(`INSERT INTO "people" ("id","name","role","updatedAt") VALUES (gen_random_uuid(), $1, 'driver', now()) RETURNING "id"`, [name(x)]);
  const [drives, idle] = [await person("drives"), await person("idle")];
  const last = await id(`SELECT "id" FROM "programmes" WHERE "title" = $1`, [name("last")]);
  await row(`INSERT INTO "trips" ("id","programmeId","driverId","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2::uuid, now())`, [last, drives]);
  await row(`INSERT INTO "alert_recipients" ("alert","executive","pa","along","driver","updatedAt") VALUES ('onTheWay', true, true, false, true, now()) ON CONFLICT ("alert") DO UPDATE SET "driver" = true`);
  try {
    // Made at eight, not at midnight: a day changed early in the morning still gets its message.
    await row(`DELETE FROM "alerts" WHERE "key" = $1`, [`onTheWay:${day}`]);
    work([{ do: "refresh", at: at("06:00") }]);
    expect(await alerts()).toHaveLength(0);
    await round("08:01");
    const to = (await row(`SELECT d."personId" FROM "alert_deliveries" d JOIN "alerts" a ON a."id" = d."alertId" WHERE a."key" = $1 AND d."personId" IS NOT NULL`, [`onTheWay:${day}`])).map((r) => r.personId);
    expect(to).toContain(drives);
    expect(to).not.toContain(idle);
  } finally {
    await row(`DELETE FROM "alert_recipients" WHERE "alert" = 'onTheWay'`);
    await row(`DELETE FROM "trips" WHERE "programmeId" = $1::uuid`, [last]);
    await row(`UPDATE "people" SET "active" = false WHERE "id" = ANY($1::uuid[])`, [[drives, idle]]);
  }
});

test("the programme, the day and Today show them; a phone has no sideways scroll", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  const first = await id(`SELECT "id" FROM "programmes" WHERE "title" = $1`, [name("first")]);
  for (const [path, title] of [[`/programmes/${first}?tab=travel`, "Our works near here"], [`/calendar/${day}`, "Our works on the way"]]) {
    await page.goto(path);
    const box = page.getByRole("region", { name: title });
    await expect(box).toContainText(name("three"));
    await expect(box).toContainText("km");
    for (const x of ["done", "removed", "far"]) await expect(box).not.toContainText(name(x));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
  }
  await page.goto(`/calendar/${quiet}`);
  await expect(page.getByRole("region", { name: "Our works on the way" })).toHaveCount(0);

  // The same message as a card on Today (its time moved to now; the test database only).
  await row(`UPDATE "alerts" SET "sendFrom" = (now() AT TIME ZONE 'UTC') - interval '1 minute', "expiresAt" = (now() AT TIME ZONE 'UTC') + interval '1 hour' WHERE "key" = $1`, [`onTheWay:${day}`]);
  await page.goto("/?tab=answers");
  await page.getByRole("button", { name: /of our works on today's way/ }).click();
  await expect(page.locator(".alert-sheet")).toContainText(name("three"));
  await page.getByRole("link", { name: "See the works" }).click();
  await expect(page.getByRole("region", { name: "Our works on the way" })).toContainText(name("three"));
  clean();
});
