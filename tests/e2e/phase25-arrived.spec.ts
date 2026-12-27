import { randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { drivesTo, login, noConsoleErrors, query, signedInPage, putBot } from "./helpers";
import { buttons, clearSent, says, sent, taps, work } from "./telegram";

// The owner's wishes of 26 Dec 2026 (DECISIONS 67-72): "arrived?" and "left from there?" in Telegram and
// in the app, on time or not, papers and licences 30 and 7 days before, several officers for a stage, and
// one profile for the member's own login. Telegram is played: no real chat is ever written to.

const tag = Math.random().toString(36).slice(2, 8);
const name = (x: string) => `E2E T25 ${x} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[] = []) => String((await row(sql, p))[0].id);
const ist = (days = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + days * 86_400_000));
/** "10:05 AM" in IST, so many minutes from now. */
const clock = (minutes: number) => new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(Date.now() + minutes * 60_000)).replace(/\s/g, " ");
const TOKEN = `123456789:${"A".repeat(35)}`;
const ONE = randomInt(1_000_000, 9_000_000) * 1000 + 1;
const DRIVER = ONE + 1;
const OTHER = ONE + 2;
let driver = "";
let other = "";
const press = (chat: number, text: string) => {
  const m = sent(chat).filter((x) => buttons(x).length).at(-1)!;
  const b = buttons(m).find((x) => x.text === text);
  if (!b?.callback_data) throw new Error(`no button ${text} in ${JSON.stringify(buttons(m))}`);
  return taps(chat, b.callback_data, m);
};
const minutesFromNow = (d: unknown) => Math.round((new Date(d as string).getTime() - Date.now()) / 60_000);

async function programme(x: string, from: number, to: number, trip = "") {
  const place = await id(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, 8.89, 76.61, now()) RETURNING "id"`, [name(`${x} hall`)]);
  const p = await id(
    `INSERT INTO "programmes" ("id","title","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, (now() AT TIME ZONE 'UTC') + $2 * interval '1 minute', (now() AT TIME ZONE 'UTC') + $3 * interval '1 minute', $4::uuid, now()) RETURNING "id"`,
    [name(x), from, to, place],
  );
  await row(`INSERT INTO "trips" ("id","programmeId","driverId","ownMinutes","updatedAt"${trip ? `,"departedAt","arrivedAt"` : ""}) VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 5, now()${trip ? `,${trip}` : ""})`, [p, driver]);
  await drivesTo(p, driver);
  return p;
}
const open = async (p: string) => (await row(`SELECT "id", "kind", "sendFrom" AT TIME ZONE 'UTC' AS "sendFrom" FROM "alerts" WHERE "programmeId" = $1::uuid AND "state" = 'open'`, [p])) as { id: string; kind: string; sendFrom: Date }[];
/** Makes the alerts, keeps only the one of this programme, sends it. */
async function send(p: string, kind: string) {
  work([{ do: "refresh" }]);
  const mine = await open(p);
  expect(mine.map((a) => a.kind)).toEqual([kind]);
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND "id" <> $1::uuid`, [mine[0].id]);
  work([{ do: "jobs" }]);
}
const trip = async (p: string) => (await row(`SELECT t."departedAt" AT TIME ZONE 'UTC' AS "departedAt", t."arrivedAt" AT TIME ZONE 'UTC' AS "arrivedAt", p."overAt" AT TIME ZONE 'UTC' AS "overAt", p."endsAt" AT TIME ZONE 'UTC' AS "endsAt", p."startsAt" AT TIME ZONE 'UTC' AS "startsAt" FROM "programmes" p JOIN "trips" t ON t."programmeId" = p."id" WHERE p."id" = $1::uuid`, [p]))[0];

const status = async (p: string) => (await row(`SELECT "status" FROM "programmes" WHERE "id" = $1::uuid`, [p]))[0].status;

test.use({ actionTimeout: 20_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(200_000);
  clearSent();
  const ga = await signedInPage(browser, "ga");
  if (!(await row(`SELECT 1 FROM "system_settings" WHERE "key" = 'telegram.botToken'`)).length) {
    await putBot(ga, TOKEN);
  }
  await ga.close();
  await row(`DELETE FROM "telegram_links" WHERE "userId" IN (SELECT "id" FROM "user" WHERE "username" LIKE 'e2e\\_%')`);
  await row(`UPDATE "user" SET "alertLabel" = 'pa', "locale" = 'en', "quietFrom" = NULL, "quietUntil" = NULL WHERE "username" IN ($1, $2)`, [login("one").username, login("two").username]);
  await row(`DELETE FROM "alert_recipients"`);
  const person = (x: string) => id(`INSERT INTO "people" ("id","name","role","locale","updatedAt") VALUES (gen_random_uuid(), $1, 'driver', 'en', now()) RETURNING "id"`, [name(x)]);
  driver = await person("driver");
  other = await person("other driver");
  await row(`INSERT INTO "telegram_links" ("id","userId","chatId","telegramUserId") SELECT gen_random_uuid(), "id", $2, $2 FROM "user" WHERE "username" = $1`, [login("one").username, String(ONE)]);
  for (const [p, chat] of [[driver, DRIVER], [other, OTHER]]) await row(`INSERT INTO "telegram_links" ("id","personId","chatId","telegramUserId") VALUES (gen_random_uuid(), $1::uuid, $2, $2)`, [p, String(chat)]);
});

test.beforeEach(async () => {
  // Other tests leave programmes on today (some marked attended by a worker run with a later clock): with a later one "left from there?" is rightly not asked.
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "status" IN ('planned', 'attended') AND "title" LIKE 'E2E %' AND "startsAt" BETWEEN (now() AT TIME ZONE 'UTC') - interval '1 day' AND (now() AT TIME ZONE 'UTC') + interval '2 days'`);
});

test.afterAll(async () => {
  await row(`DELETE FROM "telegram_links" WHERE "chatId" = ANY($1)`, [[ONE, DRIVER, OTHER].map(String)]);
  await row(`UPDATE "user" SET "alertLabel" = 'pa' WHERE "username" = $1`, [login("one").username]);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T25 %'`);
  await row(`DELETE FROM "vehicle_papers" WHERE "vehicleId" IN (SELECT "id" FROM "vehicles" WHERE "name" LIKE 'E2E T25 %')`);
  await row(`UPDATE "vehicles" SET "active" = false, "defaultDriverId" = NULL WHERE "name" LIKE 'E2E T25 %'`);
  await row(`UPDATE "people" SET "active" = false, "licenceUntil" = NULL WHERE "name" LIKE 'E2E T25 %'`);
});

test("arrived? in Telegram: more time once, then the real time typed; the end asks whether they left", async () => {
  test.setTimeout(300_000);
  const p = await programme("Arrive", -2, 40);
  clearSent();
  await send(p, "arrivedYet");
  for (const c of [ONE, DRIVER]) expect(sent(c), String(c)).toHaveLength(1);
  expect(sent(OTHER)).toHaveLength(0);
  expect(buttons(sent(DRIVER)[0]).map((b) => b.text)).toEqual(expect.arrayContaining(["Arrived on time", "Arrived now", "Type the time", "5 min", "10 min", "Another time"]));

  // Ten more minutes, pressed twice at once: once, and the other one is told. Nothing official moves.
  const before = await trip(p);
  const ten = press(DRIVER, "10 min");
  work([{ do: "updates", together: true, list: [ten, ten] }]);
  const [again] = await open(p);
  expect(again.kind).toBe("arrivedYet");
  expect(Math.abs(minutesFromNow(again.sendFrom) - 10)).toBeLessThanOrEqual(2);
  expect(sent(ONE).filter((m) => /10 min/.test(String(m.text)))).toHaveLength(1);
  const after = await trip(p);
  expect([after.startsAt, after.endsAt]).toEqual([before.startsAt, before.endsAt]);
  work([{ do: "refresh" }]);
  expect((await open(p)).map((a) => a.id)).toEqual([again.id]);

  // Then the time itself: words are asked again, a time to come is refused, 1 minute ago counts.
  await row(`UPDATE "alerts" SET "sendFrom" = now() - interval '1 minute' WHERE "id" = $1::uuid`, [again.id]);
  work([{ do: "jobs" }]);
  work([{ do: "updates", list: [press(DRIVER, "Type the time"), says(DRIVER, "a while ago")] }]);
  expect((await trip(p)).arrivedAt).toBeNull();
  work([{ do: "updates", list: [says(DRIVER, clock(30))] }]);
  expect((await trip(p)).arrivedAt).toBeNull();
  work([{ do: "updates", list: [press(DRIVER, "Type the time"), says(DRIVER, clock(-1))] }]);
  const t = await trip(p);
  expect(Math.abs(minutesFromNow(t.arrivedAt) + 1)).toBeLessThanOrEqual(1);
  expect(t.departedAt).toBeNull();
  expect(await row(`SELECT "actorName" AS a, "channel" AS c FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'trip.arrived'`, [p])).toEqual([{ a: name("driver"), c: "telegram" }]);
  expect(await open(p)).toHaveLength(0);

  // Its end came: left from there? Ten minutes longer moves only the assumed end.
  await row(`UPDATE "programmes" SET "startsAt" = "startsAt" - interval '60 minutes', "endsAt" = (now() AT TIME ZONE 'UTC') - interval '1 minute' WHERE "id" = $1::uuid`, [p]);
  await row(`UPDATE "trips" SET "arrivedAt" = "arrivedAt" - interval '60 minutes' WHERE "programmeId" = $1::uuid`, [p]);
  // The worker has marked it attended already: "left from there?" is asked all the same.
  await row(`UPDATE "programmes" SET "status" = 'attended', "statusAt" = now() WHERE "id" = $1::uuid`, [p]);
  clearSent();
  await send(p, "overYet");
  work([{ do: "updates", list: [press(ONE, "10 min")] }]);
  expect(Math.abs(minutesFromNow((await trip(p)).endsAt) - 10)).toBeLessThanOrEqual(2);
  // Still there: not attended yet.
  expect(await status(p)).toBe("planned");
  const [later] = await open(p);
  expect(later.kind).toBe("overYet");
  await row(`UPDATE "alerts" SET "sendFrom" = now() - interval '1 minute' WHERE "id" = $1::uuid`, [later.id]);
  work([{ do: "jobs" }]);
  const left = press(ONE, "Left");
  work([{ do: "updates", together: true, list: [left, left, press(DRIVER, "Left")] }]);
  expect(Math.abs(minutesFromNow((await trip(p)).overAt))).toBeLessThanOrEqual(1);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'programme.over'`, [p])).toHaveLength(1);
  expect(await open(p)).toHaveLength(0);
  // They were there and have left: attended, once, and nobody is asked.
  expect(await status(p)).toBe("attended");
  expect(await row(`SELECT "actorKind" AS k, "after"->>'status' AS s FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'programme.status' ORDER BY "id"`, [p])).toEqual([{ k: "app", s: "planned" }, { k: "app", s: "attended" }]);
});

test("attended: arrived and left there answer it, arrived alone once it is over, and what a person says stays", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  const asks = (x: string) => page.locator(".ask-row:visible", { hasText: name(x) });
  // Over, and nobody marked anything: it is asked.
  const none = await programme("Silent", -120, -30);
  // Arrived is marked and the end came: attended by itself; one still on is not.
  const there = await programme("There", -120, -30, `NULL, (now() AT TIME ZONE 'UTC') - interval '120 minutes'`);
  const on = await programme("Still on", -20, 40, `NULL, (now() AT TIME ZONE 'UTC') - interval '20 minutes'`);
  work([{ do: "jobs" }, { do: "jobs" }]);
  expect([await status(none), await status(there), await status(on)]).toEqual(["planned", "attended", "planned"]);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'programme.status'`, [there])).toHaveLength(1);
  await page.goto("/?tab=answers");
  await expect(asks("Silent")).toBeVisible();
  await expect(asks("There")).toHaveCount(0);
  // The question names the time, not only AM or PM.
  await expect(asks("Silent").locator("small")).toHaveText(/\d{1,2}:\d{2} (AM|PM)$/);

  // Opened after "arrived": what was asked and when they came, not "be there at"; left from there follows.
  await row(`UPDATE "programmes" SET "reachAt" = "startsAt" - interval '10 minutes' WHERE "id" = ANY($1::uuid[])`, [[there, none]]);
  await page.goto(`/programmes/${none}`);
  await expect(page.locator(".prog-reach:visible")).toContainText("Be there at");
  await expect(page.locator(".prog-times:visible")).toHaveCount(0);
  await page.goto(`/programmes/${there}`);
  const times = page.locator(".prog-times:visible");
  await expect(times.locator("dt")).toHaveText(["Was to be there by", "Arrived"]);
  await expect(page.locator(".prog-reach:visible")).toHaveCount(0);
  await row(`UPDATE "programmes" SET "overAt" = "endsAt" WHERE "id" = $1::uuid`, [there]);
  await page.reload();
  await expect(times.locator("dt")).toHaveText(["Was to be there by", "Arrived", "Left from there"]);
  const said = await row(`SELECT to_char(x AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'FMHH12:MI AM') AS t FROM (SELECT unnest(ARRAY[p."reachAt", t."arrivedAt", p."overAt"]) AS x FROM "programmes" p JOIN "trips" t ON t."programmeId" = p."id" WHERE p."id" = $1::uuid) q`, [there]);
  await expect(times.locator("dd")).toHaveText(said.map((x) => String(x.t)));
  await row(`UPDATE "programmes" SET "overAt" = NULL, "reachAt" = NULL WHERE "id" = $1::uuid`, [there]);
  await row(`UPDATE "programmes" SET "reachAt" = NULL WHERE "id" = $1::uuid`, [none]);

  // The pressed "Attended" tapped again: asked first, and "Cancel" keeps the mark (DECISIONS 96).
  await page.goto(`/programmes/${there}`);
  const pressed = page.locator(".mark-row:visible").getByRole("button", { name: "Attended", exact: true });
  await expect(pressed).toHaveAttribute("aria-pressed", "true");
  await pressed.click();
  const off = page.getByRole("alertdialog", { name: "Take this mark away?" });
  await expect(off).toContainText("asked again");
  await off.getByRole("button", { name: "Cancel" }).click();
  await expect(off).toBeHidden();
  expect(await status(there)).toBe("attended");
  // "OK" takes it away; what a person took away the app does not put back by itself.
  await pressed.click();
  await off.getByRole("button", { name: "OK" }).click();
  await expect.poll(() => status(there)).toBe("planned");
  work([{ do: "jobs" }]);
  expect(await status(there)).toBe("planned");
  await expect(pressed).toHaveAttribute("aria-pressed", "false");
  // Marked "arrived" once more after that: it is answered again, and the question goes (owner, 26 Dec 2026).
  await page.goto("/?tab=answers");
  await expect(asks("There")).toBeVisible();
  await row(`UPDATE "trips" SET "arrivedAt" = NULL, "departedAt" = (now() AT TIME ZONE 'UTC') - interval '150 minutes' WHERE "programmeId" = $1::uuid`, [there]);
  await page.goto(`/programmes/${there}?tab=travel`);
  await page.getByRole("button", { name: /^Arrived/ }).click();
  await page.getByRole("alertdialog", { name: "When did they arrive?" }).getByRole("button", { name: /^On time \(/ }).click();
  await expect.poll(() => status(there)).toBe("attended");
  await page.goto("/?tab=answers");
  await expect(asks("There")).toHaveCount(0);
  // Back to how the app itself left it, for the next step.
  await row(`UPDATE "programmes" SET "statusById" = NULL WHERE "id" = $1::uuid`, [there]);

  // "Arrived" taken back: not attended either.
  await page.goto(`/programmes/${there}?tab=travel`);
  await page.getByRole("button", { name: "Marked by mistake? Undo" }).click();
  await expect.poll(() => status(there)).toBe("planned");

  // Moved to tomorrow after "arrived": today's mark does not make tomorrow's attended.
  const moved = await programme("Moved", -90, -20, `NULL, (now() AT TIME ZONE 'UTC') - interval '90 minutes' - interval '1 day'`);
  work([{ do: "jobs" }]);
  expect(await status(moved)).toBe("planned");

  // "So much longer" before the next one, when they have left the last one: the older one stays as it is.
  const older = await programme("Older", -200, -140, `NULL, (now() AT TIME ZONE 'UTC') - interval '200 minutes'`);
  const last = await programme("Last", -100, -40, `NULL, (now() AT TIME ZONE 'UTC') - interval '100 minutes'`);
  await row(`UPDATE "programmes" SET "overAt" = (now() AT TIME ZONE 'UTC') - interval '30 minutes' WHERE "id" = $1::uuid`, [last]);
  const next = await programme("Next", 10, 60);
  work([{ do: "jobs" }]);
  const ends = (await trip(older)).endsAt;
  await page.goto("/?tab=answers");
  await page.locator(`[data-alert]:visible`, { hasText: name("Next") }).first().getByRole("button", { name: "Later" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "10 min", exact: true }).click();
  await expect.poll(async () => (await row(`SELECT count(*)::int AS n FROM "alerts" WHERE "programmeId" = $1::uuid`, [next]))[0].n).toBe(2);
  expect((await trip(older)).endsAt).toEqual(ends);
  expect([await status(older), await status(last)]).toEqual(["attended", "attended"]);

  // A person says "not attended" for one that was arrived at: the app never changes it back.
  await row(`UPDATE "trips" SET "arrivedAt" = (now() AT TIME ZONE 'UTC') - interval '100 minutes' WHERE "programmeId" = $1::uuid`, [there]);
  await page.goto("/?tab=answers");
  await asks("There").getByRole("button", { name: /^No:/ }).click();
  await expect.poll(() => status(there)).toBe("missed");
  work([{ do: "jobs" }]);
  expect(await status(there)).toBe("missed");
  errors();
});

test("a sitting's typed end is never moved, and a times form opened before somebody said left changes nothing", async ({ browser }) => {
  test.setTimeout(240_000);
  // The one before it is put aside: with a later programme "left from there?" is rightly not asked.
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "title" = $1`, [name("Arrive")]);
  const p = await programme("House", -90, -1, `NULL, (now() AT TIME ZONE 'UTC') - interval '90 minutes'`);
  await row(`UPDATE "programmes" SET "kind" = 'parliament' WHERE "id" = $1::uuid`, [p]);
  const before = await trip(p);
  clearSent();
  await send(p, "overYet");
  work([{ do: "updates", list: [press(ONE, "10 min")] }]);
  expect((await trip(p)).endsAt).toEqual(before.endsAt);
  expect((await open(p)).map((a) => a.kind)).toEqual(["overYet"]);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'programme.longer'`, [p])).toHaveLength(0);

  const page = await signedInPage(browser, "one");
  await page.goto(`/programmes/${p}?tab=travel`);
  await page.getByRole("button", { name: "Give the time or correct it" }).click();
  const sheet = page.getByRole("dialog", { name: "When was it?" });
  await row(`UPDATE "programmes" SET "overAt" = (now() AT TIME ZONE 'UTC') - interval '1 minute' WHERE "id" = $1::uuid`, [p]);
  await sheet.locator("#arrived").fill(clock(-80));
  await sheet.locator("#arrived").blur();
  await sheet.getByRole("button", { name: "OK", exact: true }).click();
  await expect(sheet.locator(".form-answer.is-error")).toBeVisible();
  const kept = await trip(p);
  expect(kept.overAt).not.toBeNull();
  expect(kept.arrivedAt).toEqual(before.arrivedAt);
});

test("arrived? in the app: on the first page, on time with one tap, times put right, and the count", async ({ browser }) => {
  test.setTimeout(300_000);
  const p = await programme("App", -1, 60);
  work([{ do: "refresh" }]);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.goto("/?tab=dashboard");
  const card = page.locator(".tint-ask:visible", { hasText: name("App") });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Arrived on time" }).dblclick();
  await expect(card).toHaveCount(0);
  const first = await trip(p);
  expect(first.arrivedAt).toEqual(first.startsAt);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'trip.arrived'`, [p])).toHaveLength(1);

  // The real times, typed: in the wrong order and to come are refused.
  await page.goto(`/programmes/${p}?tab=travel`);
  const sheet = page.getByRole("dialog", { name: "When was it?" });
  const times = async (left: string, arrived: string) => {
    if (!(await sheet.isVisible())) await page.getByRole("button", { name: "Give the time or correct it" }).click();
    for (const [f, v] of [["left", left], ["arrived", arrived]]) {
      // Typed, as with a keyboard: the tap that opens the hours is another test's.
      await sheet.locator(`#${f}`).fill(v);
      await sheet.locator(`#${f}`).blur();
    }
    await sheet.getByRole("button", { name: "OK", exact: true }).click();
  };
  await times(clock(-5), clock(-20));
  await expect(sheet.locator(".form-answer.is-error")).toBeVisible();
  await times(clock(-20), clock(90));
  await expect(sheet.locator(".form-answer.is-error")).toBeVisible();
  expect((await trip(p)).arrivedAt).toEqual(first.arrivedAt);
  await times(clock(-40), clock(-12));
  await expect(sheet).toHaveCount(0);
  const put = await trip(p);
  expect(Math.abs(minutesFromNow(put.departedAt) + 40)).toBeLessThanOrEqual(2);
  expect(Math.abs(minutesFromNow(put.arrivedAt) + 12)).toBeLessThanOrEqual(2);
  await expect(page.getByRole("tabpanel", { name: "Travel" }).getByText(/Left at .+ · arrived at/)).toBeVisible();

  // The report counts it on time, one that came late as late, and the picture of the dashboard says it.
  const q = await programme("Late", -50, 60, `NULL, (now() AT TIME ZONE 'UTC') - interval '20 minutes'`);
  await page.goto("/reports?r=ontime&p=month");
  const line = (x: string) => page.locator(".rep-item", { hasText: name(x) });
  await expect(line("App")).toBeVisible();
  await expect(line("Late")).toContainText("30");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // A private one is never counted.
  await row(`UPDATE "programmes" SET "kind" = 'private' WHERE "id" = $1::uuid`, [q]);
  await page.reload();
  await expect(line("App")).toBeVisible();
  await expect(line("Late")).toHaveCount(0);
  const res = await page.request.get("/api/reports?r=ontime&p=month");
  expect(res.status()).toBe(200);
  await page.goto("/?tab=dashboard");
  await expect(page.locator(".dash-ontime:visible")).toContainText(/\d+ of \d+ places on time/);
  errors();
});

test("tapped late: when was it? On time, now or another time, in the app and in Telegram", async ({ browser }) => {
  test.setTimeout(300_000);
  // Due 40 minutes ago; the travel takes 20 minutes by the office's own figure.
  const p = await programme("Forgot", -40, 60);
  await row(`UPDATE "trips" SET "ownMinutes" = 20, "ownKm" = 10 WHERE "programmeId" = $1::uuid`, [p]);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.goto(`/programmes/${p}?tab=travel`);
  // The page itself reminds with a moving bell; its tap asks the same.
  await page.getByRole("button", { name: "“Left” is not marked yet" }).click();
  await page.getByRole("alertdialog", { name: "When did they leave?" }).getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Left", exact: true }).dblclick();
  const asked = page.getByRole("alertdialog", { name: "When did they leave?" });
  await expect(asked).toBeVisible();
  expect((await trip(p)).departedAt).toBeNull();
  // Closed: nothing is saved. Then a time to come is refused and the question stays.
  await asked.getByRole("button", { name: "Cancel" }).click();
  await expect(asked).toHaveCount(0);
  expect((await trip(p)).departedAt).toBeNull();
  await page.getByRole("button", { name: "Left", exact: true }).click();
  await asked.locator("#clock").fill(clock(50));
  await asked.locator("#clock").blur();
  await asked.getByRole("button", { name: "OK", exact: true }).click();
  await expect(asked.getByRole("alert")).toBeVisible();
  expect((await trip(p)).departedAt).toBeNull();
  await asked.locator("#clock").fill(clock(-55));
  await asked.locator("#clock").blur();
  await asked.getByRole("button", { name: "OK", exact: true }).click();
  await expect(asked).toHaveCount(0);
  expect(Math.abs(minutesFromNow((await trip(p)).departedAt) + 55)).toBeLessThanOrEqual(1);
  // Arrived, late as well: on time is the time to be there, whatever is tapped twice.
  await page.reload();
  await page.getByRole("button", { name: /^Arrived/ }).click();
  const there = page.getByRole("alertdialog", { name: "When did they arrive?" });
  await expect(there.getByRole("button", { name: "Just now" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await there.getByRole("button", { name: /^On time \(/ }).dblclick();
  await expect(there).toHaveCount(0);
  const t = await trip(p);
  expect(Math.abs((t.arrivedAt as Date).getTime() - (t.startsAt as Date).getTime())).toBeLessThan(60_000);
  await page.reload();
  await expect(page.getByRole("heading", { name: name("Forgot") })).toBeVisible();
  await expect(page.locator(".day-mark:visible")).toHaveCount(0);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'trip.arrived'`, [p])).toHaveLength(1);
  errors();

  // Telegram: the same message asks; nothing is marked until one is chosen, and only once.
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = $1::uuid`, [p]);
  const q = await programme("Forgot chat", 30, 90);
  await row(`UPDATE "trips" SET "ownMinutes" = 40, "ownKm" = 20 WHERE "programmeId" = $1::uuid`, [q]);
  clearSent();
  await send(q, "leftYet");
  work([{ do: "updates", list: [press(DRIVER, "Left")] }]);
  expect((await trip(q)).departedAt).toBeNull();
  // The same message has other buttons now: no second message was sent.
  expect(sent(DRIVER).filter((x) => buttons(x).length)).toHaveLength(1);
  const asks = sent(DRIVER, "editMessageReplyMarkup").at(-1)!;
  const choice = buttons(asks).find((x) => x.text === "Left just now");
  expect(choice?.callback_data).toBeTruthy();
  const now = taps(DRIVER, choice!.callback_data!, sent(DRIVER).filter((x) => buttons(x).length).at(-1)!);
  work([{ do: "updates", list: [now, now] }]);
  expect(Math.abs(minutesFromNow((await trip(q)).departedAt))).toBeLessThanOrEqual(1);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'trip.left'`, [q])).toHaveLength(1);
});

test("running late: from the time that was marked, on the schedule and once in Telegram", async ({ browser }) => {
  test.setTimeout(300_000);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "status" IN ('planned', 'attended') AND "title" LIKE $1`, [`E2E T25 % ${tag}`]);
  // Due in 10 minutes, 40 minutes of travel, left 2 minutes ago: about 28 minutes late. The next one then too.
  const p = await programme("Late one", 10, 40, `(now() AT TIME ZONE 'UTC') - interval '2 minutes', NULL`);
  const q = await programme("Late two", 45, 105);
  const far = await programme("Late secret", 110, 170);
  await row(`UPDATE "programmes" SET "kind" = 'private' WHERE "id" = $1::uuid`, [far]);
  await row(`UPDATE "trips" SET "ownMinutes" = 40 WHERE "programmeId" = $1::uuid`, [p]);
  const before = await trip(p);
  clearSent();
  work([{ do: "refresh" }]);
  const late = async () => (await row(`SELECT "id", "facts", "programmeId" FROM "alerts" WHERE "kind" = 'runningLate' AND "state" = 'open'`)) as { id: string; facts: Record<string, unknown>; programmeId: string }[];
  const [a, ...more] = await late();
  expect(more).toHaveLength(0);
  expect(a.programmeId).toBe(p);
  expect(Math.abs(Number(a.facts.late) - 28)).toBeLessThanOrEqual(1);
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND "id" <> $1::uuid`, [a.id]);
  work([{ do: "jobs" }, { do: "jobs" }]);
  const told = sent(DRIVER).filter((m) => String(m.text).includes("late"));
  expect(told).toHaveLength(1);
  // The driver has no login: only what they drive to first is told, not what comes after.
  expect(String(told[0].text)).not.toContain(name("Late two"));
  expect(a.facts.then0).toBe(name("Late two"));
  expect(String(told[0].text)).not.toContain(name("Late secret"));
  // Its first programme is called off: that message closes, the next one's people get their own.
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = $1::uuid`, [p]);
  work([{ do: "refresh" }]);
  expect((await late()).filter((x) => x.id === a.id)).toHaveLength(0);
  await row(`UPDATE "programmes" SET "status" = 'planned' WHERE "id" = $1::uuid`, [p]);
  // Nothing official moves.
  const after = await trip(p);
  expect([after.startsAt, after.endsAt]).toEqual([before.startsAt, before.endsAt]);

  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  for (const path of ["/?tab=today", `/calendar/${ist()}`]) {
    await page.goto(path);
    await expect(page.locator(".tl-item:visible", { hasText: name("Late one") }).locator("+ .tl-marks")).toHaveCount(1);
    await page.getByRole("button", { name: `Running late: ${name("Late one")}` }).click();
    const said = page.getByRole("alertdialog", { name: "Running late" });
    await expect(said).toContainText(/About (27|28|29) min late/);
    await said.getByRole("button", { name: "OK" }).click();
    await expect(page.getByRole("button", { name: `Running late: ${name("Late two")}` })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.goto(`/programmes/${p}?tab=travel`);
  await expect(page.getByRole("button", { name: `Running late: ${name("Late one")}` })).toBeVisible();
  // Arrived after all, in time: it is over everywhere.
  await row(`UPDATE "trips" SET "arrivedAt" = now() AT TIME ZONE 'UTC' WHERE "programmeId" = $1::uuid`, [p]);
  work([{ do: "refresh" }]);
  expect(await late()).toHaveLength(0);
  await page.goto(`/calendar/${ist()}`);
  await expect(page.locator(".tl-item:visible", { hasText: name("Late two") })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Running late/ })).toHaveCount(0);
  // 40 minutes of travel done in 2: asked about, never changed by itself; a reason closes it for these times only.
  const odd = page.getByRole("button", { name: `Is this time right?: ${name("Late one")}` });
  await odd.click();
  const ask = page.getByRole("alertdialog", { name: "Is this time right?" });
  await ask.getByRole("button", { name: "It is right" }).click();
  await expect(ask.locator(".form-answer.is-error")).toBeVisible();
  await expect(ask.getByRole("link", { name: "Correct the times" })).toHaveAttribute("href", `/programmes/${p}?tab=travel&times=1`);
  await ask.getByLabel("Reason").fill("Already near");
  await ask.getByRole("button", { name: "It is right" }).dblclick();
  await expect(odd).toHaveCount(0);
  expect((await row(`SELECT "timesReason" AS r FROM "trips" WHERE "programmeId" = $1::uuid`, [p]))[0].r).toBe("Already near");
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'trip.timesKept'`, [p])).toHaveLength(1);
  await row(`UPDATE "trips" SET "arrivedAt" = "arrivedAt" + interval '1 minute' WHERE "programmeId" = $1::uuid`, [p]);
  await page.goto(`/programmes/${p}?tab=travel&times=1`);
  await expect(page.getByRole("dialog", { name: "When was it?" })).toBeVisible();
  await page.goto(`/programmes/${p}`);
  await expect(odd).toBeVisible();
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = ANY($1::uuid[])`, [[p, q, far]]);
  errors();
});

test("papers and licences: 30 and 7 days before, once each, and only to the driver concerned", async ({ browser }) => {
  test.setTimeout(300_000);
  const car = await id(`INSERT INTO "vehicles" ("id","name","defaultDriverId","updatedAt") VALUES (gen_random_uuid(), $1, $2::uuid, now()) RETURNING "id"`, [name("car"), driver]);
  const paper = await id(`INSERT INTO "vehicle_papers" ("id","vehicleId","kind","validUntil","updatedAt") VALUES (gen_random_uuid(), $1::uuid, 'insurance', $2::date, now()) RETURNING "id"`, [car, ist(30)]);
  await row(`UPDATE "people" SET "licenceUntil" = $2::date WHERE "id" = $1::uuid`, [other, ist(7)]);
  const keys = [`paperEnds:${paper}:${ist(30)}:30`, `paperEnds:licence-${other}:${ist(7)}:7`];
  clearSent();
  const nine = `${ist()}T09:00:00+05:30`;
  work([{ do: "refresh", at: nine }]);
  expect((await row(`SELECT "key" FROM "alerts" WHERE "key" = ANY($1) AND "state" = 'open' ORDER BY "key"`, [keys])).map((x) => x.key)).toEqual([...keys].sort());
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND NOT ("key" = ANY($1))`, [keys]);
  work([{ do: "jobs", at: nine }, { do: "jobs", at: nine }]);
  const to = (chat: number) => sent(chat).map((m) => String(m.text)).join("\n");
  // Two at one time are one message with both lines.
  expect(sent(ONE)).toHaveLength(1);
  expect(to(ONE)).toContain(name("car"));
  expect(to(ONE)).toContain(name("other driver"));
  expect(sent(DRIVER)).toHaveLength(1);
  expect(to(DRIVER)).toContain(name("car"));
  expect(to(DRIVER)).not.toContain(name("other driver"));
  expect(sent(OTHER)).toHaveLength(1);
  expect(to(OTHER)).not.toContain(name("car"));

  // The app shows what is in its last week. A new date on the paper ends the reminder.
  const page = await signedInPage(browser, "one");
  await page.goto("/?tab=answers");
  await expect(page.locator(".list-row:visible", { hasText: name("other driver") })).toBeVisible();
  await expect(page.locator(".list-row:visible", { hasText: name("car") })).toHaveCount(0);
  await row(`UPDATE "vehicle_papers" SET "validUntil" = $2::date WHERE "id" = $1::uuid`, [paper, ist(300)]);
  await row(`UPDATE "people" SET "licenceUntil" = $2::date WHERE "id" = $1::uuid`, [other, ist(400)]);
  work([{ do: "refresh", at: nine }]);
  expect(await row(`SELECT 1 FROM "alerts" WHERE "key" = ANY($1) AND "state" = 'open'`, [keys])).toHaveLength(0);
});

test("a stage may have several officers, and a new one is added right there", async ({ browser }) => {
  test.setTimeout(300_000);
  const officer = (x: string) => id(`INSERT INTO "officers" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [name(x)]);
  const [a, b] = [await officer("Engineer"), await officer("Overseer")];
  const stage = (await row(`SELECT "id" FROM "work_stages" WHERE "active" AND "mark" IS NULL ORDER BY "position" LIMIT 1`))[0];
  test.skip(!stage, "the nine stages come from phase6-settings");
  const fund = await id(`INSERT INTO "funds" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [name("fund")]);
  const cat = await id(`INSERT INTO "fund_categories" ("id","fundId","name","updatedAt") VALUES (gen_random_uuid(), $1::uuid, 'roads', now()) RETURNING "id"`, [fund]);
  const w = await id(`INSERT INTO "works" ("id","categoryId","name","fy","since","sanctioned","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, 2026, '2026-04-01', 100000, now()) RETURNING "id"`, [cat, name("road")]);
  await row(`INSERT INTO "work_moves" ("id","workId","stageId","onDay") VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3::date)`, [w, stage.id, ist(-1)]);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.goto(`/fund/work/${w}`);
  await page.getByRole("button", { name: "File moved" }).click();
  const sheet = page.locator("dialog.sheet[open]");
  await sheet.locator("#stageId").selectOption(String(stage.id));
  for (const o of [a, b]) await sheet.locator(`input[name=officerId][value="${o}"]`).check();
  await sheet.getByRole("button", { name: "Add an officer" }).click();
  await sheet.getByLabel("Name or post").fill(name("Clerk"));
  await sheet.getByLabel("Designation").fill("Head clerk");
  await sheet.getByLabel("Phone").fill("12");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet.locator(".form-answer.is-error")).toBeVisible();
  expect(await row(`SELECT 1 FROM "officers" WHERE "name" = $1`, [name("Clerk")])).toHaveLength(0);
  await sheet.getByLabel("Phone").fill("9847012345");
  await sheet.getByRole("button", { name: "Save", exact: true }).dblclick();
  await expect.poll(async () => (await row(`SELECT 1 FROM "work_moves" WHERE "workId" = $1::uuid`, [w])).length).toBe(2);
  const [clerk] = await row(`SELECT "id", "designation", "phoneSealed" FROM "officers" WHERE "name" = $1`, [name("Clerk")]);
  expect(clerk.designation).toBe("Head clerk");
  expect(String(clerk.phoneSealed)).not.toContain("9847012345");
  expect(await row(`SELECT 1 FROM "officers" WHERE "name" = $1`, [name("Clerk")])).toHaveLength(1);
  await page.goto(`/fund/work/${w}`);
  const hold = page.locator(".work-hold");
  for (const x of ["Engineer", "Overseer", "Clerk"]) await expect(hold).toContainText(name(x));
  await expect(hold.locator('a[href^="tel:"]')).toHaveCount(1);
  // The file waits too long: the alert in the app calls the officer with one tap; Telegram has no number.
  await row(`UPDATE "work_moves" SET "onDay" = $2::date WHERE "workId" = $1::uuid`, [w, ist(-300)]);
  work([{ do: "refresh" }]);
  await row(`UPDATE "alerts" SET "sendFrom" = now() - interval '1 minute' WHERE "workId" = $1::uuid AND "state" = 'open'`, [w]);
  await page.goto("/?tab=answers");
  await page.locator(".row-button:visible", { hasText: name("road") }).first().click();
  await expect(page.getByRole("dialog").locator('a[href="tel:+919847012345"], a[href="tel:9847012345"]').first()).toContainText(name("Clerk"));
  expect(JSON.stringify(await row(`SELECT * FROM "audit_logs" WHERE "entityId" = ANY($1)`, [[w, String(clerk.id)]]))).not.toContain("9847012345");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  errors();
});

test("the member's own login: one profile, and the member's photo by itself", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.goto("/profile");
  await page.getByRole("button", { name: /Add a photo|Change photo/ }).click();
  const png = await sharp({ create: { width: 90, height: 90, channels: 3, background: { r: 20, g: 90, b: 160 } } }).png().toBuffer();
  await page.locator("dialog[open] input[type=file]").setInputFiles({ name: "m.png", mimeType: "image/png", buffer: png });
  await page.locator("dialog[open]").getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText("Photo saved.")).toBeVisible();
  const me = page.locator(".me-btn:visible");
  await page.goto("/more");
  // The PA's login keeps both profiles and never gets the member's photo.
  await expect(me.locator('img[src^="/api/member-photo"]')).toHaveCount(0);
  await me.click();
  await expect(page.locator("dialog[open]").getByRole("link", { name: "My profile" })).toBeVisible();

  await row(`UPDATE "user" SET "alertLabel" = 'executive' WHERE "username" = $1`, [login("one").username]);
  try {
    await page.goto("/more");
    const img = me.locator('img[src^="/api/member-photo"]');
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await me.click();
    const sheet = page.locator("dialog[open]");
    await expect(sheet.getByRole("link")).toHaveCount(1);
    await sheet.getByRole("link", { name: "Profile", exact: true }).click();
    await page.waitForURL(/\/profile$/);
    await expect(page.getByRole("link", { name: "My profile" })).toHaveCount(0);
    await page.goto("/profile/me");
    await page.waitForURL(/\/profile$/);
  } finally {
    await row(`UPDATE "user" SET "alertLabel" = 'pa' WHERE "username" = $1`, [login("one").username]);
  }
  errors();
});
