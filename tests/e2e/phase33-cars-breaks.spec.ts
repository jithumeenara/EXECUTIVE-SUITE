import { randomInt } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { goesAlong, login, noConsoleErrors, putBot, query, signedInPage } from "./helpers";
import { buttons, clearSent, sent, taps, work } from "./telegram";

// The owner's wishes of 27 Dec 2026 (docs/rebuild/UPDATE9.md): the usual car is there by itself, another one
// for a day, from a programme on or only there; the car at the other end of a train; a break on the way.
// Telegram is played: no real chat is ever written to.

const tag = Math.random().toString(36).slice(2, 8);
const name = (x: string) => `E2E T33 ${x} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[] = []) => String((await row(sql, p))[0].id);
const ist = (days = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + days * 86_400_000));
const place = (x: string, lat: number, lng: number) => id(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (uuidv7(), $1, $2, $3, now()) RETURNING "id"`, [name(x), lat, lng]);
const at = (x: string, day: string, from: string, to: string, placeId: string, kind = "official") =>
  id(`INSERT INTO "programmes" ("id","title","kind","startsAt","endsAt","placeId","updatedAt") VALUES (uuidv7(), $1, $5, $2::timestamptz AT TIME ZONE 'UTC', $3::timestamptz AT TIME ZONE 'UTC', $4::uuid, now()) RETURNING "id"`, [name(x), `${day}T${from}:00+05:30`, `${day}T${to}:00+05:30`, placeId, kind]);
const car = async (p: string) =>
  (await row(`SELECT d."name" AS "driver", v."name" AS "car", c."words", l."pickupName" AS "there" FROM "trips" t LEFT JOIN "people" d ON d."id" = t."driverId" LEFT JOIN "vehicles" v ON v."id" = t."vehicleId" LEFT JOIN "car_choices" c ON c."id" = t."carChoiceId" LEFT JOIN "trip_legs" l ON l."id" = t."rideLegId" WHERE t."programmeId" = $1::uuid`, [p]))[0] ?? { driver: null, car: null, words: null, there: null };
const settle = () => work([{ do: "jobs" }]);
/** A day at least so far ahead with nothing on it, on the day before or on the days after. */
const freeDay = async (span = 1) => {
  for (let i = 0; i < 100; i++) {
    const n = 60 + randomInt(400);
    const r = [`${ist(n - 1)}T00:00:00+05:30`, `${ist(n + span)}T00:00:00+05:30`];
    if ((await row(`SELECT 1 FROM "programmes" WHERE "startsAt" >= $1::timestamptz AT TIME ZONE 'UTC' AND "startsAt" < $2::timestamptz AT TIME ZONE 'UTC' LIMIT 1`, r)).length) continue;
    if ((await row(`SELECT 1 FROM "trip_legs" WHERE "departsAt" >= $1::timestamptz AT TIME ZONE 'UTC' - interval '50 days' AND "departsAt" < $2::timestamptz AT TIME ZONE 'UTC'`, r)).length) continue;
    return n;
  }
  throw new Error("no free day");
};
const line = (page: Page, p: string) => page.locator(`.tl-way:has(+ a[href="/programmes/${p}"])`);
const visible = (page: Page, css: string) => page.locator(css).filter({ visible: true });

let rajan = "";
let biju = "";
let innova = "";
let others: string[] = [];
let marked: string[] = [];

test.use({ actionTimeout: 20_000 });
test.beforeAll(async () => {
  others = (await row(`UPDATE "vehicles" SET "active" = false WHERE "active" RETURNING "id"`)).map((x) => String(x.id));
  marked = (await row(`SELECT "id" FROM "vehicles" WHERE "usual"`)).map((x) => String(x.id));
  await row(`UPDATE "vehicles" SET "usual" = false WHERE "usual"`);
  const person = (x: string, role: string) => id(`INSERT INTO "people" ("id","name","role","locale","updatedAt") VALUES (uuidv7(), $1, $2, 'en', now()) RETURNING "id"`, [name(x), role]);
  rajan = await person("Rajan", "driver");
  biju = await person("Biju", "driver");
  await person("Suresh", "gunman");
  innova = await id(`INSERT INTO "vehicles" ("id","name","defaultDriverId","updatedAt") VALUES (uuidv7(), $1, $2::uuid, now()) RETURNING "id"`, [name("Innova"), rajan]);
});
test.afterAll(async () => {
  await row(`DELETE FROM "member_bases" WHERE "label" LIKE 'E2E T33 %'`);
  await row(`DELETE FROM "trip_legs" WHERE "toText" LIKE 'E2E T33 %' OR "fromText" LIKE 'E2E T33 %'`);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T33 %'`);
  await row(`DELETE FROM "car_choices" WHERE "driverId" IN (SELECT "id" FROM "people" WHERE "name" LIKE 'E2E T33 %') OR "vehicleId" IN (SELECT "id" FROM "vehicles" WHERE "name" LIKE 'E2E T33 %') OR "words" LIKE 'E2E T33 %' OR ("programmeId" IS NULL AND "createdAt" > now() AT TIME ZONE 'UTC' - interval '1 hour')`);
  await row(`UPDATE "vehicles" SET "active" = false, "usual" = false, "defaultDriverId" = NULL WHERE "name" LIKE 'E2E T33 %'`);
  await row(`UPDATE "people" SET "active" = false WHERE "name" LIKE 'E2E T33 %'`);
  await row(`UPDATE "vehicles" SET "active" = true WHERE "id" = ANY($1::uuid[])`, [others]);
  await row(`UPDATE "vehicles" SET "usual" = true WHERE "id" = ANY($1::uuid[])`, [marked]);
  settle();
});

test("the usual car is there by itself; another one for the day, until a date, from here on and only here", async ({ browser }) => {
  test.setTimeout(420_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const usual = () => row(`SELECT "name" FROM "vehicles" WHERE "usual"`);
  // A second car that is not the usual one: the only one until now stays it, now marked.
  await page.goto("/settings/people/new?kind=vehicle");
  await expect(page.getByLabel("The usual car")).not.toBeChecked();
  await page.getByLabel("Name", { exact: true }).fill(name("Van"));
  await page.getByRole("button", { name: "Add a vehicle" }).dblclick();
  await page.waitForURL(/\/vehicle\/[0-9a-f-]+$/);
  expect(await usual()).toEqual([{ name: name("Innova") }]);
  // Another one is ticked as the usual one: the first is not any more. Never two.
  await page.goto("/settings/people/new?kind=vehicle");
  await page.getByLabel("Name", { exact: true }).fill(name("Ertiga"));
  await page.getByLabel("The usual car").check();
  await page.getByRole("button", { name: "Add a vehicle" }).dblclick();
  await page.waitForURL(/\/vehicle\/[0-9a-f-]+$/);
  expect(await usual()).toEqual([{ name: name("Ertiga") }]);
  await page.goto(`/settings/people/vehicle/${innova}`);
  await page.getByLabel("The usual car").check();
  await page.getByRole("button", { name: "Save", exact: true }).first().dblclick();
  await expect.poll(usual).toEqual([{ name: name("Innova") }]);

  const n = await freeDay(3);
  const day = ist(n);
  const [hall, school, club] = [await place("hall", 8.89, 76.61), await place("school", 9.0, 76.6), await place("club", 9.05, 76.53)];
  const [a, b, c, next] = [await at("one", day, "09:00", "10:00", hall), await at("two", day, "12:00", "13:00", school), await at("three", day, "16:00", "17:00", club), await at("next day", ist(n + 1), "10:00", "11:00", hall)];
  const secret = await at("secret", day, "14:00", "14:30", club, "private");
  settle();
  const mine = { driver: name("Rajan"), car: name("Innova"), words: null, there: null };
  for (const x of [a, b, c, next]) expect(await car(x), x).toEqual(mine);
  expect((await car(secret)).driver).toBeNull();
  // The people along never come by themselves.
  expect(await row(`SELECT 1 FROM "trip_people" x JOIN "trips" t ON t."id" = x."tripId" WHERE t."programmeId" = ANY($1::uuid[])`, [[a, b, c, next]])).toHaveLength(0);

  // The day's row: two small pictures. Nothing changes on the way: nothing is said.
  await page.goto(`/calendar/${day}`);
  const tools = visible(page, ".stay-row").first();
  await expect(tools.getByRole("button", { name: "Change the car" })).toBeVisible();
  await expect(tools.getByRole("button", { name: "Change who goes along" })).toBeVisible();
  await expect(visible(page, ".tl-car")).toHaveCount(0);
  const sheet = page.getByRole("dialog", { name: "Car" });
  const save = async () => {
    await sheet.getByRole("button", { name: "Save", exact: true }).dblclick();
    await expect(sheet).toBeHidden();
  };
  // Another driver this day: every programme of it, not the next day. A double tap makes one choice.
  await tools.getByRole("button", { name: "Change the car" }).click();
  await sheet.getByRole("radio", { name: name("Innova"), exact: true }).check();
  await expect(sheet.getByRole("radio", { name: name("Rajan"), exact: true })).toBeChecked();
  await sheet.getByRole("radio", { name: name("Biju"), exact: true }).check();
  await save();
  for (const x of [a, b, c]) expect((await car(x)).driver, x).toBe(name("Biju"));
  expect(await car(next)).toEqual(mine);
  expect(await row(`SELECT 1 FROM "car_choices" WHERE "driverId" = $1::uuid`, [biju])).toHaveLength(1);

  // Until a date: also on the next day. It can be ended.
  await tools.getByRole("button", { name: "Change the car" }).click();
  await sheet.getByRole("radio", { name: name("Ertiga"), exact: true }).check();
  await sheet.getByRole("radio", { name: name("Biju"), exact: true }).check();
  await sheet.getByRole("radio", { name: "Until a date" }).check();
  await sheet.getByLabel("Last day").fill(ist(n + 1));
  await save();
  expect(await car(next)).toMatchObject({ driver: name("Biju"), car: name("Ertiga") });
  // The day's own choice stands before the stand-in.
  expect(await car(a)).toMatchObject({ driver: name("Biju"), car: name("Innova") });
  await page.goto(`/calendar/${ist(n + 1)}`);
  await visible(page, ".stay-row").first().getByRole("button", { name: "Change the car" }).click();
  await sheet.getByRole("button", { name: "End it, back to the usual one" }).dblclick();
  await expect.poll(async () => car(next)).toEqual(mine);

  // "As usual" for the day again; then from the second programme on, and only at the third.
  const at2 = async (p: string) => {
    await page.goto(`/programmes/${p}`);
    await visible(page, ".car-chips").getByRole("button", { name: /^Change the car/ }).click();
  };
  await page.goto(`/calendar/${day}`);
  await tools.getByRole("button", { name: "Change the car" }).click();
  await sheet.getByRole("radio", { name: /^As usual/ }).check();
  await save();
  expect(await car(b)).toMatchObject({ driver: name("Rajan"), car: name("Innova") });
  await at2(b);
  await sheet.getByRole("radio", { name: name("Ertiga"), exact: true }).check();
  await sheet.getByRole("radio", { name: name("Biju"), exact: true }).check();
  await save();
  await expect(visible(page, ".car-chips")).toContainText(`${name("Biju")} · ${name("Ertiga")}`);
  expect(await car(a)).toMatchObject({ driver: name("Rajan") });
  for (const x of [b, c]) expect(await car(x), x).toMatchObject({ driver: name("Biju"), car: name("Ertiga") });
  await at2(c);
  await sheet.getByRole("radio", { name: "Another car" }).check();
  await sheet.getByRole("radio", { name: "Only this programme" }).check();
  // No phone number in it: it is printed as it is.
  await sheet.getByLabel("Whose car, and who drives").fill("Biju 98765 43210");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet.locator(".form-answer.is-error")).toContainText("Leave the phone number out");
  await sheet.getByLabel("Whose car, and who drives").fill(name("organisers’ jeep"));
  await save();
  expect(await car(c)).toEqual({ driver: null, car: null, words: name("organisers’ jeep"), there: null });
  // Said on the day's line, only where it changes; nothing of the private one.
  await page.goto(`/calendar/${day}`);
  await expect(visible(page, ".tl-car")).toHaveCount(2);
  await expect(line(page, b).locator(".tl-car")).toHaveText(`From here: ${name("Biju")} · ${name("Ertiga")}`);
  await expect(line(page, c).locator(".tl-car")).toHaveText(`From here: ${name("organisers’ jeep")}`);
  // Begun: a choice for the day leaves it as it is.
  await row(`UPDATE "trips" SET "departedAt" = now() AT TIME ZONE 'UTC' WHERE "programmeId" = $1::uuid`, [a]);
  await tools.getByRole("button", { name: "Change the car" }).click();
  await sheet.getByRole("radio", { name: "No car from us" }).check();
  await save();
  expect(await car(a)).toMatchObject({ driver: name("Rajan") });
  // The one driver of the line is switched off: nobody drives with a person who is not there.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  clean();
});

test("after a train the car there is in the plan until the way back; at home the usual one fetches them", async ({ browser }) => {
  test.setTimeout(300_000);
  const n = await freeDay(3);
  const [d1, d2] = [ist(n), ist(n + 1)];
  const [hall, conf, beach] = [await place("home hall", 8.9, 76.62), await place("conference", 11.25, 75.78), await place("beach", 11.26, 75.77)];
  // Where they live has to be on the map: home again is known by it.
  await row(`INSERT INTO "member_bases" ("id","kind","label","placeId","updatedAt") VALUES (uuidv7(), (SELECT "dayStart" FROM "member" WHERE "id" = 1), $1, $2::uuid, now())`, [name("house"), await place("house", 8.95, 76.6)]);
  const [kollam, kozhikode] = [await place("Kollam station", 8.886, 76.595), await place("Kozhikode station", 11.246, 75.781)];
  const before = await at("opening", d1, "09:00", "10:00", hall);
  const there = await at("conference", d1, "18:00", "19:00", conf);
  const there2 = await at("seminar", d2, "10:00", "11:00", beach);
  const home = await at("home again", ist(n + 2), "10:00", "11:00", hall);
  const leg = (from: string, to: string, a: string, b: string, leaves: string, comes: string) =>
    id(`INSERT INTO "trip_legs" ("id","position","mode","carrier","fromText","toText","fromPlaceId","toPlaceId","departsAt","arrivesAt","updatedAt") VALUES (uuidv7(), 1, 'train', 'E2E 1', $1, $2, $3::uuid, $4::uuid, $5::timestamptz AT TIME ZONE 'UTC', $6::timestamptz AT TIME ZONE 'UTC', now()) RETURNING "id"`, [name(from), name(to), a, b, `${leaves}:00+05:30`, `${comes}:00+05:30`]);
  const out = await leg("Kollam", "Kozhikode", kollam, kozhikode, `${d1}T11:00`, `${d1}T16:30`);
  await leg("Kozhikode", "Kollam", kozhikode, kollam, `${d2}T14:00`, `${d2}T19:30`);
  settle();
  // Nothing arranged there yet: no car from home stands on those two.
  expect(await car(before)).toMatchObject({ driver: name("Rajan") });
  for (const x of [there, there2]) expect(await car(x), x).toMatchObject({ driver: null, car: null });
  expect(await car(home)).toMatchObject({ driver: name("Rajan") });

  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto(`/calendar/${d2}`);
  await expect(visible(page, ".tl-way.is-ride")).toContainText(`The car from home fetches them: ${name("Rajan")}`);
  await page.goto(`/calendar/${d1}`);
  await expect(visible(page, ".tl-way.is-ride")).toContainText("Not arranged");
  await visible(page, ".tl-way.is-ride").click();
  await page.waitForURL(/\/tickets\//);
  await page.getByRole("button", { name: "Add who fetches them" }).click();
  const ride = page.getByRole("dialog", { name: /^Vehicle in / });
  await expect(ride.getByLabel(/^Only to the place/)).not.toBeChecked();
  await ride.locator('[name="driver"]').fill(name("Salim"));
  await ride.getByRole("button", { name: "Save", exact: true }).dblclick();
  await expect(ride).toBeHidden();
  await expect(page.getByText("Stays with them the whole time there")).toBeVisible();
  for (const x of [there, there2]) expect(await car(x), x).toMatchObject({ driver: null, there: name("Salim") });
  expect((await car(home)).driver).toBe(name("Rajan"));
  await page.goto(`/programmes/${there2}`);
  await expect(visible(page, ".car-chips")).toContainText(name("Salim"));

  // Only to the place: the next day has none.
  await page.goto(`/tickets/${out}`);
  await page.getByRole("button", { name: "Change who fetches them" }).click();
  await ride.getByLabel(/^Only to the place/).check();
  await ride.getByRole("button", { name: "Save", exact: true }).click();
  await expect(ride).toBeHidden();
  expect((await car(there)).there).toBe(name("Salim"));
  expect((await car(there2)).there).toBeNull();
  await page.goto(`/programmes/${there2}`);
  await expect(visible(page, ".car-chips")).toContainText("No car yet");
  clean();
});

test("a break on the way: planned, too long, before leaving, off again; and the line about lunch", async ({ browser }) => {
  test.setTimeout(300_000);
  const n = await freeDay();
  const day = ist(n);
  const [hall, far] = [await place("lunch hall", 8.89, 76.61), await place("lunch far", 9.3, 76.55)];
  await at("before lunch", day, "11:00", "12:45", hall);
  const b = await at("after lunch", day, "14:05", "15:00", far);
  await row(`INSERT INTO "trips" ("id","programmeId","ownMinutes","ownKm","ownRoad","updatedAt") SELECT uuidv7(), $1::uuid, 60, 50, NULL, now()`, [b]);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto(`/calendar/${day}`);
  await expect(page.getByText(/^Little time for lunch/).filter({ visible: true })).toHaveCount(1);
  const way = line(page, b);
  const leaves = async () => /Leave at (\S+ [AP]M)/.exec(await way.innerText())![1];
  const minutes = (s: string) => {
    const m = /(\d+):(\d+) ([AP]M)/.exec(s)!;
    return ((Number(m[1]) % 12) + (m[3] === "PM" ? 12 : 0)) * 60 + Number(m[2]);
  };
  const first = minutes(await leaves());
  const sheet = page.getByRole("dialog", { name: "Break on the way" });
  const cup = way.getByRole("button", { name: /break before/ });
  await cup.click();
  await sheet.getByRole("radio", { name: "Tea" }).check();
  await sheet.getByRole("radio", { name: "Another number of minutes" }).check();
  await sheet.getByRole("textbox", { name: "Another number of minutes" }).fill("10");
  await sheet.getByLabel(/^Place/).fill("Aryaas <b>");
  await sheet.getByRole("button", { name: "Save", exact: true }).dblclick();
  await expect(sheet).toBeHidden();
  await expect(way.locator(".tl-pause")).toHaveText("Tea, 10 min, Aryaas <b>");
  const trip = async () => (await row(`SELECT "breakMinutes" AS m, "breakKind" AS k, "breakOnWay" AS w, "version" AS v FROM "trips" WHERE "programmeId" = $1::uuid`, [b]))[0];
  expect(await trip()).toMatchObject({ m: 10, k: "tea", w: true, v: 2 });
  expect(minutes(await leaves())).toBeLessThanOrEqual(first);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'trip.break'`, [b])).toHaveLength(1);
  // An hour does not fit: so many minutes are missing, and no red mark or "too late".
  await cup.click();
  await sheet.getByRole("radio", { name: "Meal" }).check();
  await sheet.getByRole("radio", { name: "1 hr", exact: true }).check();
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(way.locator(".is-late")).toContainText("short for it");
  // A meal is planned: nothing more to say about lunch.
  await expect(page.getByText(/^Little time for lunch/).filter({ visible: true })).toHaveCount(0);
  expect((await row(`SELECT "startsAt"::text AS s FROM "programmes" WHERE "id" = $1::uuid`, [b]))[0].s).toContain("08:35");
  // Before leaving: the time to leave stays as it was.
  await cup.click();
  await sheet.getByRole("radio", { name: "15 min", exact: true }).check();
  await sheet.getByRole("radio", { name: "Before they leave" }).check();
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(way.locator(".tl-pause")).toContainText("before leaving");
  expect(minutes(await leaves())).toBe(first);
  await cup.click();
  await sheet.getByRole("button", { name: "Take the break off" }).dblclick();
  await expect(sheet).toBeHidden();
  await expect(way.locator(".tl-pause")).toHaveCount(0);
  expect((await trip()).m).toBeNull();
  clean();
});

test("a break nobody planned: on Telegram and in the app; “arrived?” waits; taken back", async ({ browser }) => {
  test.setTimeout(420_000);
  const [ONE, DRIVER, STRANGER] = [0, 1, 2].map((x) => randomInt(1_000_000, 9_000_000) * 1000 + x);
  clearSent();
  const ga = await signedInPage(browser, "ga");
  if (!(await row(`SELECT 1 FROM "system_settings" WHERE "key" = 'telegram.botToken'`)).length) await putBot(ga, `123456789:${"A".repeat(35)}`);
  await ga.close();
  await row(`DELETE FROM "telegram_links" WHERE "userId" IN (SELECT "id" FROM "user" WHERE "username" LIKE 'e2e\\_%')`);
  await row(`UPDATE "user" SET "alertLabel" = 'pa', "locale" = 'en', "quietFrom" = NULL, "quietUntil" = NULL WHERE "username" = $1`, [login("one").username]);
  await row(`DELETE FROM "alert_recipients"`);
  await row(`INSERT INTO "telegram_links" ("id","userId","chatId","telegramUserId") SELECT gen_random_uuid(), "id", $2, $2 FROM "user" WHERE "username" = $1`, [login("one").username, String(ONE)]);
  for (const [p, chat] of [[rajan, DRIVER], [biju, STRANGER]]) await row(`INSERT INTO "telegram_links" ("id","personId","chatId","telegramUserId") VALUES (gen_random_uuid(), $1::uuid, $2, $2)`, [p, String(chat)]);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "status" IN ('planned', 'attended') AND "title" LIKE 'E2E %' AND "startsAt" BETWEEN (now() AT TIME ZONE 'UTC') - interval '1 day' AND (now() AT TIME ZONE 'UTC') + interval '2 days'`);
  try {
    const hall = await place("break hall", 8.89, 76.61);
    const p = await id(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","placeId","updatedAt") VALUES (uuidv7(), $1, (now() AT TIME ZONE 'UTC') + interval '52 minutes', (now() AT TIME ZONE 'UTC') + interval '112 minutes', $2::uuid, now()) RETURNING "id"`, [name("break one"), hall]);
    await row(`INSERT INTO "trips" ("id","programmeId","ownMinutes","updatedAt") VALUES (uuidv7(), $1::uuid, 30, now())`, [p]);
    work([{ do: "refresh" }]);
    const open = async () => (await row(`SELECT "id", "kind", "sendFrom" AT TIME ZONE 'UTC' AS "sendFrom" FROM "alerts" WHERE "programmeId" = $1::uuid AND "state" = 'open'`, [p])) as { id: string; kind: string; sendFrom: Date }[];
    const mine = await open();
    expect(mine.map((x) => x.kind)).toEqual(["leftYet"]);
    await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND "id" <> $1::uuid`, [mine[0].id]);
    work([{ do: "jobs" }]);
    expect((await car(p)).driver).toBe(name("Rajan"));
    const asked = sent(DRIVER).filter((x) => buttons(x).length).at(-1)!;
    const left = buttons(asked).find((x) => x.text === "Left")!;
    work([{ do: "updates", list: [taps(DRIVER, left.callback_data!, asked)] }]);
    const now = () => [...sent(DRIVER, "editMessageText"), ...sent(DRIVER, "editMessageReplyMarkup")];
    expect(now()).not.toHaveLength(0);
    const press = (list: { text: string; callback_data?: string }[], text: string | RegExp) => {
      const b = list.find((x) => (typeof text === "string" ? x.text === text : text.test(x.text)));
      if (!b?.callback_data) throw new Error(`no ${text} in ${JSON.stringify(list)}`);
      return b.callback_data;
    };
    const said = buttons(sent(DRIVER, "editMessageText").at(-1)!);
    expect(said.map((x) => x.text)).toEqual(["Arrived now", "☕ A break"]);
    const rows = async () => (await row(`SELECT "breakTaken" AS n, "breakUntil" AT TIME ZONE 'UTC' AS u, "departedAt" AT TIME ZONE 'UTC' AS d FROM "trips" WHERE "programmeId" = $1::uuid`, [p]))[0];
    // A stranger to this trip, with the button of somebody else: nothing.
    work([{ do: "updates", list: [taps(STRANGER, press(said, "☕ A break").replace(/:Q$/, ":Q30"), asked), taps(DRIVER, press(said, "☕ A break").replace(/:Q$/, ":Q999"), asked)] }]);
    expect((await rows()).n).toBeNull();
    work([{ do: "updates", list: [taps(DRIVER, press(said, "☕ A break"), asked)] }]);
    // What for, and then how long (owner, 27 Dec 2026: update 10).
    const what = buttons(sent(DRIVER, "editMessageReplyMarkup").at(-1)!);
    expect(what.map((x) => x.text)).toEqual(["🍛 Meal", "☕ Tea", "🛋 Rest", "Something else", "← Back"]);
    work([{ do: "updates", list: [taps(DRIVER, press(what, "☕ Tea"), asked)] }]);
    const ask = buttons(sent(DRIVER, "editMessageReplyMarkup").at(-1)!);
    expect(ask.map((x) => x.text)).toEqual(["15 min", "30 min", "45 min", expect.stringMatching(/^(60 min|1 h)/), "← Back"]);
    // Twice at once: one break.
    const half = taps(DRIVER, press(ask, "30 min"), asked);
    work([{ do: "updates", together: true, list: [half, half] }]);
    let t = await rows();
    expect(t.n).toBe(30);
    expect(await row(`SELECT "actorName" AS a, "channel" AS c FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'trip.breakOn'`, [p])).toEqual([{ a: name("Rajan"), c: "telegram" }]);
    // "Arrived?" waits for the road and the break, although it starts before that.
    work([{ do: "refresh" }]);
    const arrive = (await open()).find((x) => x.kind === "arrivedYet");
    if (arrive) expect(arrive.sendFrom.getTime()).toBeGreaterThanOrEqual((t.d as Date).getTime() + 59 * 60_000);

    // The app shows it, and takes it back.
    // The office sees the break and has no cup of its own; somebody going along has it (owner, 27 Dec 2026).
    const page = await signedInPage(browser, "one");
    const clean = noConsoleErrors(page);
    await page.goto("/?tab=day");
    const way = line(page, p).filter({ visible: true });
    const cup = way.getByRole("button", { name: /break before/ });
    await expect(way.locator(".tl-pause")).toContainText("Tea break, until");
    await expect(cup).toHaveCount(0);
    await goesAlong("one", p);
    await page.reload();
    await cup.click();
    const sheet = page.getByRole("dialog", { name: "They stop for a break" });
    await sheet.getByRole("button", { name: "Take back" }).dblclick();
    await expect(sheet).toBeHidden();
    await expect.poll(async () => (await rows()).n).toBeNull();
    // Telegram still shows the old button: nothing is on any more, and the message is right again.
    work([{ do: "updates", list: [taps(DRIVER, press(buttons(sent(DRIVER, "editMessageReplyMarkup").at(-1)!), /take back$/), asked)] }]);
    expect(buttons(sent(DRIVER, "editMessageReplyMarkup").at(-1)!).map((x) => x.text)).toEqual(["Arrived now", "☕ A break"]);
    // Said in the app: 15 minutes, with when they would be there.
    const length = (x: string) => sheet.locator(".cup-length").filter({ hasText: new RegExp(`^${x}`) });
    const start = sheet.getByRole("button", { name: "Start the break" });
    await cup.click();
    await expect(length("15 min")).toContainText(/There at about .* · in time/);
    await length("15 min").click();
    await start.dblclick();
    await expect(sheet).toBeHidden();
    t = await rows();
    expect(t.n).toBe(15);
    // That one is over; another one said by mistake is taken back: the first stays counted.
    await row(`UPDATE "trips" SET "breakUntil" = (now() AT TIME ZONE 'UTC') - interval '1 minute' WHERE "programmeId" = $1::uuid`, [p]);
    await page.reload();
    await cup.click();
    await length("30 min").click();
    await start.dblclick();
    await expect(sheet).toBeHidden();
    expect((await rows()).n).toBe(45);
    // Moving again after 10 of the 30: 15 + 10 are kept.
    await row(`UPDATE "trips" SET "breakUntil" = (now() AT TIME ZONE 'UTC') + interval '20 minutes' WHERE "programmeId" = $1::uuid`, [p]);
    await page.reload();
    await cup.click();
    await sheet.getByRole("button", { name: "We are moving again" }).dblclick();
    await expect(sheet).toBeHidden();
    await expect.poll(async () => (await rows()).n).toBe(25);
    await expect(way.locator(".tl-pause")).not.toContainText("until");
    // One said by mistake is taken back: the 25 before it stay counted.
    await cup.click();
    await length("45 min").click();
    await start.dblclick();
    await expect(sheet).toBeHidden();
    await cup.click();
    await sheet.getByRole("button", { name: "Take back" }).dblclick();
    await expect(sheet).toBeHidden();
    expect((await rows()).n).toBe(25);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    clean();
  } finally {
    await row(`DELETE FROM "telegram_links" WHERE "chatId" = ANY($1)`, [[ONE, DRIVER, STRANGER].map(String)]);
  }
});
