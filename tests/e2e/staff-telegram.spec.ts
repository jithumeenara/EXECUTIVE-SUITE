import { execFile, execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { promisify } from "node:util";
import { expect, test, type APIRequestContext } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// Staff on Telegram: the day sheet goes to that day's people only, and a driver marks the own trip
// with the buttons under its message. The worker's job runs in its own process with Telegram
// replaced (staff-messages-run.ts); the taps come in through the webhook, as Telegram sends them.

const BASE = process.env.E2E_BASE_URL!;
const run = Date.now();
const chatOf = { driver: 980_000_000 + (run % 1_000_000) * 10, gunman: 980_000_001 + (run % 1_000_000) * 10, other: 980_000_002 + (run % 1_000_000) * 10 };
const DAY = "2027-08-10";
const title = `E2E sheet library ${run}`;
const webhookSecret = () => createHmac("sha256", Buffer.from(envValue("SETTINGS_ENCRYPTION_KEY"), "base64url")).update("telegram-webhook-v1").digest("base64url");

type Sent = { chat: string; text: string; buttons: { text: string; callback_data?: string; url?: string }[][] };
const command = (ist: string, flags: string[]) => ["node_modules/tsx/dist/cli.mjs", "--conditions=react-server", "tests/e2e/staff-messages-run.ts", new Date(`${ist}:00+05:30`).toISOString(), ...flags];
/** Only messages to this test's chats are returned. */
function read(out: string): { sent: Sent[]; calls: number } {
  const r = JSON.parse(out.split("\n").find((l) => l.startsWith("RESULT "))!.slice(7)) as { sent: Sent[]; calls: number };
  return { calls: r.calls, sent: r.sent.filter((s) => Object.values(chatOf).map(String).includes(s.chat)) };
}
/** The worker's job at this IST time. */
const runAt = (ist: string, ...flags: string[]) => read(execFileSync(process.execPath, command(ist, flags), { encoding: "utf8", env: process.env }));
const worker = (ist: string, ...flags: string[]) => runAt(ist, ...flags).sent;
const runLater = async (ist: string) => read((await promisify(execFile)(process.execPath, command(ist, []), { encoding: "utf8", env: process.env })).stdout).sent;

type Reply = { method?: string; text?: string; show_alert?: boolean; reply_markup?: { inline_keyboard: { text: string; callback_data?: string }[][] } };
let updateId = run % 1_000_000;
async function tap(api: APIRequestContext, data: string, chat: number, from = chat): Promise<Reply> {
  const res = await api.post(`${BASE}/api/telegram/webhook`, {
    headers: { "x-telegram-bot-api-secret-token": webhookSecret() },
    data: { update_id: updateId++, callback_query: { id: `cb${updateId}`, from: { id: from, is_bot: false }, data, message: { message_id: 42, chat: { id: chat, type: "private" } } } },
  });
  expect(res.status()).toBe(200);
  return res.json();
}

let db: pg.Client;
let mine: string;
const ids: Record<string, string> = {};
const insert = async (sql: string, values: unknown[]) => (await db.query(`${sql} RETURNING id`, values)).rows[0].id as string;
const trip = async (from: string, leaves: Date, drivers: string[]) => {
  const arrives = new Date(leaves.getTime() + 45 * 60_000);
  const id = await insert(`INSERT INTO journeys (id, "executiveId", origin, destination, "plannedDeparture", "plannedArrival", "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'Town Hall', $3, $4, now())`, [mine, from, leaves.toISOString(), arrives.toISOString()]);
  for (const [i, driver] of drivers.entries()) {
    await insert(
      `INSERT INTO journey_segments (id, "journeyId", position, mode, "fromPlace", "toPlace", "departAt", "arriveAt", "driverId", "driverName", "bookingRef", notes, "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'ROAD_OWN_CAR', $3, 'Town Hall', $4, $5, $6, 'Somebody', 'BOOKING-SECRET', 'NOTE-SECRET', now())`,
      [id, i + 1, from, leaves.toISOString(), arrives.toISOString(), driver],
    );
  }
  return id;
};
const journey = async (id: string) => (await db.query(`SELECT status, "actualDeparture", "actualArrival" FROM journeys WHERE id = $1`, [id])).rows[0];

test.describe("staff on Telegram", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ storageState: { cookies: [], origins: [] } });

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    mine = await insert(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [`E2E Sheet executive ${run}`]);
    for (const k of ["driver", "gunman", "other"] as const) {
      ids[k] = await insert(`INSERT INTO drivers (id, name, "isDriver", active, "updatedAt") VALUES (gen_random_uuid(), $1, $2, true, now())`, [`E2E Sheet ${k} ${run}`, k !== "gunman"]);
      await db.query(`INSERT INTO driver_telegram_links (id, "driverId", "chatId", "telegramUserId", "linkedAt") VALUES (gen_random_uuid(), $1, $2, $2, '2026-01-01')`, [ids[k], String(chatOf[k])]);
    }
    ids.programme = await insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'PLANNED', now())`, [mine, title, `${DAY}T04:00:00Z`, `${DAY}T05:00:00Z`]);
    ids.draft = await insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, 'DRAFT-SECRET', $2, $3, 'DRAFT', now())`, [mine, `${DAY}T06:00:00Z`, `${DAY}T07:00:00Z`]);
    ids.trip = await trip("Guest house", new Date(`${DAY}T03:00:00Z`), [ids.driver]);
    await db.query(`INSERT INTO day_people (id, "executiveId", date, "driverId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now())`, [mine, DAY, ids.gunman]);
  });
  test.afterAll(async () => {
    const staff = [ids.driver, ids.gunman, ids.other];
    for (const id of staff) await db.query(`DELETE FROM reminder_log WHERE key LIKE '%' || $1 || '%'`, [id]);
    await db.query(`DELETE FROM day_people WHERE "executiveId" = $1`, [mine]);
    await db.query(`DELETE FROM journeys WHERE "executiveId" = $1`, [mine]);
    await db.query(`DELETE FROM programmes WHERE "executiveId" = $1`, [mine]);
    await db.query(`DELETE FROM drivers WHERE id = ANY($1::uuid[])`, [staff]);
    await db.query(`DELETE FROM "user" WHERE id = $1`, [`e2esheet${run}`]);
    await db.query(`DELETE FROM executives WHERE id = $1`, [mine]);
    await db.end();
  });

  test("the evening before, only that day's people get the sheet; a change is sent once more", () => {
    test.setTimeout(120_000);
    // Before the evening time nothing is noted or sent.
    expect(worker("2027-08-09T20:50")).toEqual([]);
    // Seen at nine, sent when it has stayed the same for a few minutes, and not again.
    expect(worker("2027-08-09T21:00")).toEqual([]);
    const sheets = worker("2027-08-09T21:06");
    expect(sheets.map((s) => s.chat).sort()).toEqual([String(chatOf.driver), String(chatOf.gunman)].sort());
    const driver = sheets.find((s) => s.chat === String(chatOf.driver))!.text;
    const gunman = sheets.find((s) => s.chat === String(chatOf.gunman))!.text;
    // The driver: the own trip. The one who goes along: the whole day.
    expect(driver).toContain("Guest house → Town Hall");
    expect(driver).toContain("You drive");
    expect(driver).not.toContain(title);
    expect(gunman).toContain("Guest house → Town Hall");
    expect(gunman).toContain(`<b>09:30–10:30</b>  ${title}`);
    for (const text of [driver, gunman]) expect(text).not.toMatch(/SECRET/);
    expect(worker("2027-08-09T21:20")).toEqual([]);
  });

  test("several changes make one message, and somebody taken off the day is told", async () => {
    test.setTimeout(120_000);
    await db.query(`UPDATE programmes SET "officialStart" = $2, "officialEnd" = $3 WHERE id = $1`, [ids.programme, `${DAY}T04:30:00Z`, `${DAY}T05:30:00Z`]);
    expect(worker("2027-08-09T21:30")).toEqual([]);
    await db.query(`UPDATE programmes SET "officialStart" = $2, "officialEnd" = $3 WHERE id = $1`, [ids.programme, `${DAY}T05:00:00Z`, `${DAY}T06:00:00Z`]);
    expect(worker("2027-08-09T21:32")).toEqual([]);
    const changed = worker("2027-08-09T21:38");
    // The driver does not see the programme, so nothing changed for them.
    expect(changed.map((s) => s.chat)).toEqual([String(chatOf.gunman)]);
    expect(changed[0].text).toMatch(/^🔁 <b>മാറ്റമുണ്ട് · Changed<\/b>\n/);
    expect(changed[0].text).toContain(`<b>10:30–11:30</b>  ${title}`);

    await db.query(`DELETE FROM day_people WHERE "executiveId" = $1`, [mine]);
    expect(worker("2027-08-09T21:40")).toEqual([]);
    const off = worker("2027-08-09T21:46");
    expect(off.map((s) => s.chat)).toEqual([String(chatOf.gunman)]);
    expect(off[0].text).toContain("Nothing for you on this day.");
    expect(off[0].text).not.toContain(title);
  });

  test("before it leaves, the driver gets the trip with its button, once", () => {
    test.setTimeout(60_000);
    expect(worker(`${DAY}T07:55`)).toEqual([]);
    const [m, ...more] = worker(`${DAY}T08:00`);
    expect(more).toEqual([]);
    expect(m.chat).toBe(String(chatOf.driver));
    expect(m.text).toContain("<b>08:30–09:15</b>  Guest house → Town Hall");
    expect(m.text).not.toMatch(/SECRET/);
    expect(m.buttons.flat().map((b) => b.callback_data).filter(Boolean)).toEqual([`t:dep:${ids.trip}`]);
    expect(worker(`${DAY}T08:01`)).toEqual([]);
  });

  test("Departed, then Arrived: recorded once, with the driver's name in the history", async ({ request }) => {
    const id = await trip("Station", new Date(Date.now() + 10 * 60_000), [ids.driver]);
    const left = await tap(request, `t:dep:${id}`, chatOf.driver);
    expect(left.method).toBe("editMessageText");
    expect(left.text).toContain("Left at");
    expect(left.reply_markup?.inline_keyboard.flat().map((b) => b.callback_data).filter(Boolean)).toEqual([`t:arr:${id}`]);
    const first = await journey(id);
    expect(first).toMatchObject({ status: "IN_PROGRESS", actualArrival: null });
    // A second tap on the old button changes nothing.
    expect((await tap(request, `t:dep:${id}`, chatOf.driver)).text).toContain("Left at");
    expect((await journey(id)).actualDeparture).toEqual(first.actualDeparture);
    // "Arrived" comes up where "Departed" was: a quick second tap must not end the trip.
    expect((await tap(request, `t:arr:${id}`, chatOf.driver)).text).not.toContain("Arrived at");
    expect((await journey(id)).status).toBe("IN_PROGRESS");
    await db.query(`UPDATE journeys SET "actualDeparture" = "actualDeparture" - interval '40 minutes' WHERE id = $1`, [id]);
    const there = await tap(request, `t:arr:${id}`, chatOf.driver);
    expect(there.text).toContain("Arrived at");
    expect(there.reply_markup?.inline_keyboard.flat() ?? []).toEqual([]);
    expect((await journey(id)).status).toBe("COMPLETED");
    const log = await db.query(`SELECT action, summary, "actorId" FROM audit_logs WHERE "entityId" = $1 ORDER BY "createdAt"`, [id]);
    expect(log.rows.map((r) => r.action)).toEqual(["journey.departed", "journey.arrived"]);
    expect(log.rows[0].summary).toContain(`(E2E Sheet driver ${run}, Telegram)`);
  });

  test("nobody else can mark it: another driver, another Telegram user, a cancelled trip", async ({ request }) => {
    const id = await trip("Airport", new Date(Date.now() + 10 * 60_000), [ids.driver, ids.other]);
    const untouched = { status: "PLANNED", actualDeparture: null, actualArrival: null };
    for (const [data, chat, from, says] of [
      [`t:dep:${id}`, chatOf.other, chatOf.other, "You can mark only your own trips"], // drives the last leg, not the first
      [`t:arr:${id}`, chatOf.driver, chatOf.driver, "You can mark only your own trips"], // drives the first leg, not the last
      [`t:dep:${id}`, chatOf.gunman, chatOf.gunman, "You can mark only your own trips"],
      [`t:dep:${id}`, chatOf.driver, chatOf.driver + 5, "not linked"],
      [`t:dep:${id}`, chatOf.driver + 7, chatOf.driver + 7, "not linked"],
      [`t:arr:${id}`, chatOf.other, chatOf.other, "recorded first"],
      [`p:done:${ids.programme}`, chatOf.driver, chatOf.driver, "no longer valid"],
      [`d:${DAY}`, chatOf.driver, chatOf.driver, "no longer valid"],
      [`t:dep:' OR 1=1 --`, chatOf.driver, chatOf.driver, "no longer valid"],
    ] as const) {
      const r = await tap(request, data, chat, from);
      // Somebody who drives a part of it is shown the trip as it stands; its refusal is the second reply.
      const drives = chat === from && (chat === chatOf.driver || chat === chatOf.other) && /^t:(dep|arr):[0-9a-f-]+$/.test(data);
      if (drives) expect(r.text, data).toContain("Airport → Town Hall");
      else expect(r.text, data).toContain(says);
      expect(r.text ?? "").not.toContain(title);
      expect(await journey(id)).toEqual(untouched);
    }
    await db.query(`UPDATE journeys SET status = 'CANCELLED' WHERE id = $1`, [id]);
    const r = await tap(request, `t:dep:${id}`, chatOf.driver);
    expect(r.text).toContain("This trip is cancelled");
    expect(await journey(id)).toEqual({ ...untouched, status: "CANCELLED" });
  });

  test("a login's limits hold in Telegram: no marking when not allowed, nothing when blocked", async ({ request }) => {
    test.setTimeout(90_000);
    const user = `e2esheet${run}`;
    await db.query(`INSERT INTO "user" (id, name, email, "emailVerified", role, "createdAt", "updatedAt") VALUES ($1, $2, $3, true, 'staff', now(), now())`, [user, `E2E Sheet driver ${run}`, `e2e-sheet-${run}@staff.invalid`]);
    await db.query(`UPDATE drivers SET "userId" = $2 WHERE id = $1`, [ids.driver, user]);
    await db.query(`INSERT INTO staff_access ("userId", range, travel, "markTrips", "markProgrammes", "seeContacts", "updatedAt") VALUES ($1, 'ALL', 'OWN', false, false, false, now())`, [user]);
    await db.query(`INSERT INTO staff_access_executives ("userId", "executiveId") VALUES ($1, $2)`, [user, mine]);
    const id = await trip("Harbour", new Date(Date.now() + 10 * 60_000), [ids.driver]);
    await tap(request, `t:dep:${id}`, chatOf.driver);
    expect((await journey(id)).status).toBe("PLANNED");
    // Their trip still comes, without the button they may not use.
    const now = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "T");
    const mineNow = worker(now).filter((s) => s.text.includes("Harbour") && s.buttons.length > 0);
    expect(mineNow).toHaveLength(1);
    expect(mineNow[0].buttons.flat().some((b) => b.callback_data)).toBe(false);

    await db.query(`UPDATE staff_access SET "markTrips" = true WHERE "userId" = $1`, [user]);
    // A login for a few days that is over: the buttons stop too, and nothing is sent.
    await db.query(`UPDATE staff_access SET "validUntil" = '2026-01-01' WHERE "userId" = $1`, [user]);
    expect((await tap(request, `t:dep:${id}`, chatOf.driver)).text).toContain("You can mark only your own trips");
    expect((await journey(id)).status).toBe("PLANNED");
    await db.query(`UPDATE staff_access SET "validUntil" = NULL WHERE "userId" = $1`, [user]);
    await db.query(`UPDATE "user" SET banned = true WHERE id = $1`, [user]);
    expect((await tap(request, `t:dep:${id}`, chatOf.driver)).text).toContain("You can mark only your own trips");
    expect((await journey(id)).status).toBe("PLANNED");
    await db.query(`UPDATE "user" SET banned = false WHERE id = $1`, [user]);
    // "Everyone" must use two-step sign-in: without it the login opens nothing, here neither.
    const policy = (await db.query(`SELECT value FROM system_settings WHERE key = 'security.require2fa'`)).rows[0]?.value ?? null;
    try {
      await db.query(`INSERT INTO system_settings (key, value, "updatedAt") VALUES ('security.require2fa', 'all', now()) ON CONFLICT (key) DO UPDATE SET value = 'all'`);
      await tap(request, `t:dep:${id}`, chatOf.driver);
      expect((await journey(id)).status).toBe("PLANNED");
    } finally {
      if (policy === null) await db.query(`DELETE FROM system_settings WHERE key = 'security.require2fa'`);
      else await db.query(`UPDATE system_settings SET value = $1 WHERE key = 'security.require2fa'`, [policy]);
    }
    expect((await tap(request, `t:dep:${id}`, chatOf.driver)).text).toContain("Left at");
    expect((await db.query(`SELECT "actorId" FROM audit_logs WHERE "entityId" = $1`, [id])).rows).toEqual([{ actorId: user }]);
  });

  test("a day the login may not see yet is not called empty", async () => {
    test.setTimeout(60_000);
    const user = `e2esheet${run}`;
    const other = "2027-08-12";
    const id = await trip("Museum", new Date(`${other}T03:00:00Z`), [ids.driver]);
    worker("2027-08-11T21:00");
    expect(worker("2027-08-11T21:06").map((s) => s.chat)).toEqual([String(chatOf.driver)]);
    await db.query(`UPDATE staff_access SET range = 'TODAY' WHERE "userId" = $1`, [user]);
    worker("2027-08-11T21:10");
    expect(worker("2027-08-11T21:20")).toEqual([]);
    await db.query(`UPDATE staff_access SET range = 'ALL' WHERE "userId" = $1`, [user]);
    // What the office corrects when the day is over is not a new plan.
    await db.query(`UPDATE journey_segments SET "fromPlace" = 'Museum gate' WHERE "journeyId" = $1`, [id]);
    worker(`${other}T22:00`);
    expect(worker(`${other}T22:10`)).toEqual([]);
  });

  test("nothing is lost when the internet is down, and it is not tried for everybody in turn", async () => {
    test.setTimeout(90_000);
    const day = "2027-08-14";
    const a = await trip("Beach", new Date(`${day}T03:00:00Z`), [ids.driver]);
    await trip("Lighthouse", new Date(`${day}T03:00:00Z`), [ids.other]);
    expect(runAt(`${day}T08:00`, "--offline").calls).toBe(1);
    // Two workers at the same moment send each message once.
    const both = (await Promise.all([runLater(`${day}T08:01`), runLater(`${day}T08:01`)])).flat().filter((s) => s.buttons.length > 0);
    expect(both.map((s) => s.chat).sort()).toEqual([String(chatOf.driver), String(chatOf.other)].sort());

    // Called off after the message with its button: said at once.
    await db.query(`UPDATE journeys SET status = 'CANCELLED' WHERE id = $1`, [a]);
    const off = worker(`${day}T08:05`).filter((s) => s.chat === String(chatOf.driver));
    expect(off).toHaveLength(1);
    expect(off[0].text).toContain("not going");
    expect(worker(`${day}T08:06`).filter((s) => s.text.includes("not going"))).toEqual([]);
    // Back on again: the trip comes once more.
    await db.query(`UPDATE journeys SET status = 'PLANNED' WHERE id = $1`, [a]);
    expect(worker(`${day}T08:07`).filter((s) => s.buttons.length > 0).map((s) => s.chat)).toEqual([String(chatOf.driver)]);
  });

  test("a trip moved there and back, and a later leg after the first car left", async () => {
    test.setTimeout(120_000);
    const day = "2027-08-16";
    const id = await trip("Temple", new Date(`${day}T03:00:00Z`), [ids.driver]);
    const move = async (leg: number, hm: string) => {
      await db.query(`UPDATE journey_segments SET "departAt" = $3 WHERE "journeyId" = $1 AND position = $2`, [id, leg, `${day}T${hm}:00Z`]);
      if (leg === 1) await db.query(`UPDATE journeys SET "plannedDeparture" = $2 WHERE id = $1`, [id, `${day}T${hm}:00Z`]);
    };
    const to = (k: "driver" | "other", sent: Sent[]) => sent.filter((s) => s.chat === String(chatOf[k]) && !s.text.includes("📅")).map((s) => s.text);
    expect(to("driver", worker(`${day}T08:00`))[0]).toContain("🚗 <b>08:30");
    await move(1, "02:55");
    expect(to("driver", worker(`${day}T08:02`))[0]).toContain("🚗 <b>08:25");
    // Put back: the newest message must not keep the wrong time.
    await move(1, "03:00");
    expect(to("driver", worker(`${day}T08:04`))[0]).toContain("🚗 <b>08:30");
    expect(to("driver", worker(`${day}T08:05`))).toEqual([]);
    // Far later: there is no button yet, only the new time.
    await move(1, "05:00");
    expect(to("driver", worker(`${day}T08:06`))[0]).toContain("08:30 → 10:30");

    // The car has left; the driver of the next leg is told 11:00, then it becomes 12:30.
    await db.query(`INSERT INTO journey_segments (id, "journeyId", position, mode, "fromPlace", "toPlace", "departAt", "arriveAt", "driverId", "updatedAt") VALUES (gen_random_uuid(), $1, 2, 'ROAD_OWN_CAR', 'Kochi airport', 'Town Hall', $2, $3, $4, now())`, [id, `${day}T05:30:00Z`, `${day}T08:00:00Z`, ids.other]);
    await db.query(`UPDATE journeys SET status = 'IN_PROGRESS', "actualDeparture" = $2, "plannedArrival" = $3 WHERE id = $1`, [id, `${day}T05:00:00Z`, `${day}T08:00:00Z`]);
    expect(to("other", worker(`${day}T10:35`))[0]).toContain("🚗 <b>11:00");
    await move(2, "07:00");
    const moved = worker(`${day}T10:37`);
    expect(to("other", moved)[0]).toContain("11:00 → 12:30");
    expect(to("driver", moved)).toEqual([]);
  });

  test("a programme that ends: the driver alone can answer, and so can who goes along", async ({ request }) => {
    test.setTimeout(150_000);
    const user = `e2esheet${run}`;
    const ist = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" }).format(d).replace(" ", "T");
    const minutes = (n: number) => new Date(Math.floor(Date.now() / 60_000) * 60_000 + n * 60_000);
    const name = `E2E over ${run}`;
    const end = minutes(3);
    const add = (status: string, from = minutes(-60), to = end) =>
      insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, $5::"ProgrammeStatus", now())`, [mine, name, from.toISOString(), to.toISOString(), status]);
    const programme = async (id: string) => (await db.query(`SELECT status, "expectedEnd" AT TIME ZONE 'UTC' AS "expectedEnd", "updatedById" FROM programmes WHERE id = $1`, [id])).rows[0];
    const asked = (at: Date) => worker(ist(at)).filter((s) => s.text.includes(name));
    const tag = (d: Date) => Math.floor(d.getTime() / 60_000).toString(36);
    // "driver" has a limited login that may not mark programmes; "other" drives without a login.
    const id = await add("CONFIRMED");
    const cars = [await trip("Beach house", minutes(-120), [ids.driver]), await trip("Beach house", minutes(-120), [ids.other])];
    for (const car of cars) await db.query(`UPDATE journeys SET "toProgrammeId" = $2 WHERE id = $1`, [car, id]);

    // Nobody goes along: the driver is asked, once, some minutes before the end.
    expect(asked(minutes(-10))).toEqual([]);
    const q = asked(minutes(0));
    expect(q.map((s) => s.chat)).toEqual([String(chatOf.other)]);
    expect(q[0].text).toContain("Is it over?");
    expect(q[0].buttons.flat().map((b) => b.callback_data)).toEqual([`p:done:${id}`, `p:x15:${id}:${tag(end)}`, `p:x30:${id}:${tag(end)}`, `p:x45:${id}:${tag(end)}`]);
    expect(asked(minutes(0))).toEqual([]);

    // Not theirs: not there, a login without the right, another Telegram user, a button of the office.
    for (const [data, chat, from] of [
      [`p:done:${id}`, chatOf.gunman, chatOf.gunman],
      [`p:x15:${id}:${tag(end)}`, chatOf.gunman, chatOf.gunman],
      [`p:done:${id}`, chatOf.driver, chatOf.driver],
      [`p:done:${id}`, chatOf.other, chatOf.other + 5],
      [`p:start:${id}`, chatOf.other, chatOf.other],
      [`p:held:${id}`, chatOf.other, chatOf.other],
      [`p:xoth:${id}:${tag(end)}`, chatOf.other, chatOf.other],
      [`p:x15:${id}`, chatOf.other, chatOf.other],
    ] as const) {
      const r = await tap(request, data, chat, from);
      expect(r.text, data).toMatch(/no longer valid|not linked/);
      expect(r.text ?? "").not.toContain(name);
      expect(await programme(id), data).toEqual({ status: "CONFIRMED", expectedEnd: null, updatedById: null });
    }

    // +15, tapped several times at once: fifteen minutes, not more.
    const taps = await Promise.all(Array.from({ length: 5 }, () => tap(request, `p:x15:${id}:${tag(end)}`, chatOf.other)));
    expect(taps.some((r) => r.text?.includes("Runs over until"))).toBe(true);
    const longer = new Date(end.getTime() + 15 * 60_000);
    expect((await programme(id)).expectedEnd).toEqual(longer);
    expect((await db.query(`SELECT summary, "actorId" FROM audit_logs WHERE "entityId" = $1`, [id])).rows).toEqual([{ summary: expect.stringContaining(`(E2E Sheet other ${run}, Telegram)`), actorId: null }]);

    // Asked again at the new end, now also somebody put on the day; the first answer counts for all.
    await db.query(`INSERT INTO day_people (id, "executiveId", date, "driverId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) ON CONFLICT DO NOTHING`, [mine, ist(minutes(-60)).slice(0, 10), ids.gunman]);
    expect(asked(new Date(longer.getTime() - 4 * 60_000)).map((s) => s.chat).sort()).toEqual([String(chatOf.gunman), String(chatOf.other)].sort());
    // A few minutes have passed since "+15" (right after it, "Over" is refused: see the next test).
    await db.query(`UPDATE programme_status_events SET "createdAt" = "createdAt" - interval '2 minutes' WHERE "programmeId" = $1`, [id]);
    const over = await tap(request, `p:done:${id}`, chatOf.gunman);
    expect(over.text).toContain("✅ <b>കഴിഞ്ഞു · Over</b>");
    expect(over.reply_markup?.inline_keyboard.flat() ?? []).toEqual([]);
    expect((await programme(id)).status).toBe("COMPLETED");
    const late = await tap(request, `p:x30:${id}:${tag(longer)}`, chatOf.other);
    expect(late.text).toContain("✅ <b>കഴിഞ്ഞു · Over</b>");
    expect(await programme(id)).toMatchObject({ status: "COMPLETED", expectedEnd: longer });
    const notes = (await db.query(`SELECT "toStatus", note FROM programme_status_events WHERE "programmeId" = $1 ORDER BY "createdAt", id`, [id])).rows;
    expect(notes.map((n) => n.toStatus)).toEqual(["CONFIRMED", "ONGOING", "COMPLETED"]);
    expect(notes[2].note).toContain(`E2E Sheet gunman ${run}, via Telegram`);

    // A login that may mark programmes is asked and recorded as itself; a later programme is nobody's to end.
    await db.query(`UPDATE staff_access SET "markProgrammes" = true WHERE "userId" = $1`, [user]);
    const going = await add("ONGOING");
    const later = await add("CONFIRMED", minutes(30), minutes(90));
    await db.query(`UPDATE journeys SET "fromProgrammeId" = $2, "toProgrammeId" = $3 WHERE id = $1`, [cars[0], going, later]);
    expect((await tap(request, `p:done:${later}`, chatOf.driver)).text).toContain("no longer valid");
    expect((await tap(request, `p:done:${going}`, chatOf.driver)).text).toContain("Over");
    expect(await programme(going)).toMatchObject({ status: "COMPLETED", updatedById: user });
    expect((await programme(later)).status).toBe("CONFIRMED");
    // A cancelled one shows that, and stays cancelled.
    await db.query(`UPDATE programmes SET status = 'CANCELLED', "officialStart" = $2 WHERE id = $1`, [later, minutes(-30).toISOString()]);
    expect((await tap(request, `p:done:${later}`, chatOf.driver)).text).toContain("Cancelled");
    expect((await programme(later)).status).toBe("CANCELLED");
    await db.query(`DELETE FROM day_people WHERE "executiveId" = $1`, [mine]);
  });

  test.describe("the first answer counts", () => {
    const minutes = (n: number) => new Date(Math.floor(Date.now() / 60_000) * 60_000 + n * 60_000);
    const tag = (d: Date) => Math.floor(d.getTime() / 60_000).toString(36);
    const end = minutes(5);
    const add = async (what: string) => {
      const id = await insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'CONFIRMED', now())`, [mine, `E2E ${what} ${run}`, minutes(-60).toISOString(), end.toISOString()]);
      await db.query(`UPDATE journeys SET "toProgrammeId" = $2 WHERE id = $1`, [await trip("Beach house", minutes(-120), [ids.other]), id]);
      return id;
    };
    const programme = async (id: string) => (await db.query(`SELECT status, "expectedEnd" AT TIME ZONE 'UTC' AS "expectedEnd" FROM programmes WHERE id = $1`, [id])).rows[0];

    // "Over" takes the place of "+15": a double tap must not end the programme.
    test("no “Over” right after “+15”", async ({ request }) => {
      const twice = await add("double tap");
      const longer = new Date(end.getTime() + 15 * 60_000);
      expect((await tap(request, `p:x15:${twice}:${tag(end)}`, chatOf.other)).text).toContain("Runs over until");
      const second = await tap(request, `p:done:${twice}`, chatOf.other);
      expect(await programme(twice)).toEqual({ status: "CONFIRMED", expectedEnd: longer });
      expect(second.text).toContain("in a minute");
      await db.query(`UPDATE programme_status_events SET "createdAt" = "createdAt" - interval '2 minutes' WHERE "programmeId" = $1`, [twice]);
      expect((await tap(request, `p:done:${twice}`, chatOf.other)).text).toContain("✅ <b>കഴിഞ്ഞു · Over</b>");
      expect((await programme(twice)).status).toBe("COMPLETED");
    });

    // Somebody ends it while "+45" is on its way: the tap waits for that row and then finds it over.
    test("nothing is added to a programme that was just ended", async ({ request }) => {
      const racing = await add("race");
      const other = new pg.Client({ connectionString: envValue("DATABASE_URL") });
      await other.connect();
      try {
        await other.query("BEGIN");
        await other.query(`UPDATE programmes SET status = 'COMPLETED' WHERE id = $1`, [racing]);
        const late = tap(request, `p:x45:${racing}:${tag(end)}`, chatOf.other);
        await expect.poll(async () => (await db.query(`SELECT 1 FROM pg_locks WHERE NOT granted`)).rowCount, { timeout: 20_000 }).toBeGreaterThan(0);
        await other.query("COMMIT");
        expect((await late).text).toContain("✅ <b>കഴിഞ്ഞു · Over</b>");
      } finally {
        await other.end();
      }
      expect(await programme(racing)).toEqual({ status: "COMPLETED", expectedEnd: null });
      expect((await db.query(`SELECT 1 FROM programme_status_events WHERE "programmeId" = $1`, [racing])).rowCount).toBe(0);
    });
  });

  test("a driver who works as a PA has one chat for both: the trips and the schedule", async ({ request }) => {
    test.setTimeout(90_000);
    const user = `e2esheet${run}`;
    const ist = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" }).format(d).replace(" ", "T");
    const say = async (text: string) =>
      (await (await request.post(`${BASE}/api/telegram/webhook`, { headers: { "x-telegram-bot-api-secret-token": webhookSecret() }, data: { update_id: updateId++, message: { message_id: 50, chat: { id: chatOf.driver, type: "private" }, from: { id: chatOf.driver, is_bot: false }, text } } })).json()) as Reply;
    await db.query(`UPDATE "user" SET role = 'pa' WHERE id = $1`, [user]);
    await db.query(`INSERT INTO executive_assignments (id, "userId", "executiveId", role) VALUES (gen_random_uuid(), $1, $2, 'BACKUP')`, [user, mine]);
    await db.query(`DELETE FROM driver_telegram_links WHERE "driverId" = $1`, [ids.driver]);
    await db.query(`INSERT INTO telegram_links (id, "userId", "chatId", "telegramUserId") VALUES (gen_random_uuid(), $1, $2, $2)`, [user, String(chatOf.driver)]);
    try {
      const soon = new Date(Date.now() + 10 * 60_000);
      const id = await trip("Both chats", soon, [ids.driver]);
      const sent = worker(ist(new Date())).filter((s) => s.text.includes("Both chats"));
      expect(sent.map((s) => s.chat)).toEqual([String(chatOf.driver)]);
      expect(sent[0].buttons.flat().some((b) => b.callback_data === `t:dep:${id}`)).toBe(true);
      expect((await tap(request, `t:dep:${id}`, chatOf.driver)).text).toContain("Left at");
      expect((await journey(id)).status).toBe("IN_PROGRESS");
      expect((await db.query(`SELECT "actorId" FROM audit_logs WHERE "entityId" = $1`, [id])).rows).toEqual([{ actorId: user }]);
      // The office's commands work in the same chat, for their executive.
      const end = new Date(Math.floor(Date.now() / 60_000) * 60_000 + 3 * 60_000);
      const p = await insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'CONFIRMED', now())`, [mine, `E2E both ${run}`, new Date(end.getTime() - 3_600_000).toISOString(), end.toISOString()]);
      expect((await say("today")).text).toContain(`E2E both ${run}`);
      // "Is it over?" for the driver who brings them there, answered here too.
      await db.query(`UPDATE journeys SET "toProgrammeId" = $2 WHERE id = $1`, [id, p]);
      expect((await tap(request, `p:done:${p}`, chatOf.driver)).text).toContain("✅ <b>കഴിഞ്ഞു · Over</b>");
      expect((await db.query(`SELECT status, "updatedById" FROM programmes WHERE id = $1`, [p])).rows).toEqual([{ status: "COMPLETED", updatedById: user }]);
      // Somebody else's trip stays somebody else's.
      const theirs = await trip("Other car", soon, [ids.other]);
      await tap(request, `t:dep:${theirs}`, chatOf.driver);
      expect((await journey(theirs)).status).toBe("PLANNED");
    } finally {
      await db.query(`DELETE FROM telegram_links WHERE "userId" = $1`, [user]);
      await db.query(`DELETE FROM executive_assignments WHERE "userId" = $1`, [user]);
      await db.query(`UPDATE "user" SET role = 'staff' WHERE id = $1`, [user]);
      await db.query(`INSERT INTO driver_telegram_links (id, "driverId", "chatId", "telegramUserId", "linkedAt") VALUES (gen_random_uuid(), $1, $2, $2, '2026-01-01')`, [ids.driver, String(chatOf.driver)]);
    }
  });

  test("resetting the login ends the staff chat too", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, storageState: authFile("superadmin") });
    const page = await ctx.newPage();
    page.on("dialog", (d) => void d.accept());
    await page.goto(`/settings/users/e2esheet${run}`);
    await page.getByRole("button", { name: "Block account", exact: true }).click();
    await expect(page.getByRole("button", { name: "Unblock account", exact: true })).toBeVisible();
    await expect.poll(async () => (await db.query(`SELECT 1 FROM driver_telegram_links WHERE "driverId" = $1`, [ids.driver])).rowCount).toBe(0);
    await ctx.close();
    await db.query(`INSERT INTO driver_telegram_links (id, "driverId", "chatId", "telegramUserId", "linkedAt") VALUES (gen_random_uuid(), $1, $2, $2, '2026-01-01')`, [ids.driver, String(chatOf.driver)]);
    await db.query(`UPDATE "user" SET banned = false WHERE id = $1`, [`e2esheet${run}`]);
  });

  test("a chat that blocked the bot is unlinked", async () => {
    test.setTimeout(60_000);
    await db.query(`UPDATE journeys SET "plannedDeparture" = $2, "plannedArrival" = $3 WHERE id = $1`, [ids.trip, `${DAY}T10:00:00Z`, `${DAY}T10:45:00Z`]);
    await db.query(`UPDATE journey_segments SET "departAt" = $2, "arriveAt" = $3 WHERE "journeyId" = $1`, [ids.trip, `${DAY}T10:00:00Z`, `${DAY}T10:45:00Z`]);
    worker(`${DAY}T15:05`, "--gone");
    expect((await db.query(`SELECT 1 FROM driver_telegram_links WHERE "driverId" = $1`, [ids.driver])).rowCount).toBe(0);
  });

  test("the office sees in the popup that people are told on Telegram", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, storageState: authFile("superadmin"), viewport: { width: 360, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(`/calendar?view=day&date=${DAY}&executive=${mine}`);
    await page.getByRole("main").getByRole("button", { name: /^(Add people|Change)$/ }).first().click();
    await expect(page.getByText("get this day as a message the evening before")).toBeVisible();
    await ctx.close();
  });
});
