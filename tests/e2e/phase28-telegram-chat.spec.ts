import { randomInt } from "node:crypto";
import { expect, request as pwRequest, test } from "@playwright/test";
import { drivesTo, login, noConsoleErrors, putBot, query, signedInPage } from "./helpers";
import { buttons, clearSent, says, sent, taps, telegramDown, work } from "./telegram";

// Update 7: a question nobody answered comes again and then goes to the PA; the live location of
// somebody going along, only while they share it; clearing of a chat. Telegram is played.

const tag = Date.now().toString(36);
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[] = []) => String((await row(sql, p))[0].id);
const chat = () => randomInt(1_000_000, 9_000_000) * 1000 + 1;
const PA = chat();
const ALONG = chat();
const OTHER = chat();
let along = "";
let other = "";
let pa = "";

const person = async (name: string, c: number) => {
  const p = await id(`INSERT INTO "people" ("id", "name", "role", "locale", "updatedAt") VALUES (gen_random_uuid(), $1, 'staff', 'en', now()) RETURNING "id"`, [`E2E ${name} ${tag}`]);
  await row(`INSERT INTO "telegram_links" ("id", "personId", "chatId", "telegramUserId") VALUES (gen_random_uuid(), $1::uuid, $2, $2)`, [p, String(c)]);
  return p;
};
const programme = async (title: string, minutes: number) => {
  const p = await id(`INSERT INTO "programmes" ("id", "title", "startsAt", "endsAt", "updatedAt") VALUES (gen_random_uuid(), $1, now() + $2 * interval '1 minute', now() + ($2 + 60) * interval '1 minute', now()) RETURNING "id"`, [`E2E ${title} ${tag}`, minutes]);
  const t = await id(`INSERT INTO "trips" ("id", "programmeId", "updatedAt") VALUES (gen_random_uuid(), $1::uuid, now()) RETURNING "id"`, [p]);
  await row(`INSERT INTO "trip_people" ("tripId", "personId") VALUES ($1::uuid, $2::uuid)`, [t, along]);
  return p;
};
const asked = (c: number) => sent(c).filter((m) => buttons(m).length);
/** So much time passes for this question: its messages are older by that. */
const older = async (p: string, minutes: number) => {
  await row(`UPDATE "alerts" SET "sendFrom" = "sendFrom" - $2 * interval '1 minute', "toldAt" = "toldAt" - $2 * interval '1 minute' WHERE "programmeId" = $1::uuid`, [p, minutes]);
  await row(`UPDATE "alert_deliveries" SET "sentAt" = "sentAt" - $2 * interval '1 minute', "askedAt" = "askedAt" - $2 * interval '1 minute' WHERE "alertId" IN (SELECT "id" FROM "alerts" WHERE "programmeId" = $1::uuid)`, [p, minutes]);
};

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  const ga = await signedInPage(browser, "ga");
  await putBot(ga, `123456789:${"A".repeat(35)}`);
  await ga.close();
  clearSent();
  await row(`DELETE FROM "telegram_links" WHERE "userId" IN (SELECT "id" FROM "user" WHERE "username" LIKE 'e2e\\_%')`);
  await row(`DELETE FROM "alert_recipients"`);
  await row(`DELETE FROM "system_settings" WHERE "key" = 'alerts.askAgain'`);
  await row(`UPDATE "user" SET "alertLabel" = 'none' WHERE "username" LIKE 'e2e\\_%' AND "alertLabel" = 'pa'`);
  await row(`UPDATE "user" SET "alertLabel" = 'pa', "locale" = 'en', "quietFrom" = NULL, "quietUntil" = NULL WHERE "username" = $1`, [login("one").username]);
  pa = await id(`SELECT "id" FROM "user" WHERE "username" = $1`, [login("one").username]);
  await row(`INSERT INTO "telegram_links" ("id", "userId", "chatId", "telegramUserId") VALUES (gen_random_uuid(), $1, $2, $2)`, [pa, String(PA)]);
  along = await person("Goes along", ALONG);
  other = await person("Stays home", OTHER);
  // Other tests' programmes and flights of today do not matter here.
  await row(`UPDATE "trip_legs" SET "cancelledAt" = now() WHERE "cancelledAt" IS NULL AND "arrivesAt" BETWEEN now() - interval '1 day' AND now() + interval '8 days'`);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "status" = 'planned' AND "title" LIKE 'E2E %' AND "startsAt" BETWEEN now() - interval '1 day' AND now() + interval '1 day'`);
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open'`);
});
test.afterAll(() => row(`DELETE FROM "telegram_links" WHERE "chatId" = ANY($1::text[])`, [[PA, ALONG, OTHER].map(String)]));

test("nobody answers: asked twice more, then the PA is told; one message in the chat at a time", async () => {
  test.setTimeout(400_000);
  const p = await programme("Silent", 12);
  work([{ do: "jobs" }]);
  expect(asked(ALONG)).toHaveLength(1);
  expect(asked(PA)).toHaveLength(1);
  work([{ do: "jobs" }]);
  expect(asked(ALONG)).toHaveLength(1);

  // Telegram is down: the try is not lost.
  await older(p, 15);
  telegramDown(true);
  work([{ do: "jobs" }]);
  telegramDown(false);
  work([{ do: "jobs" }, { do: "jobs" }]);
  expect(asked(ALONG)).toHaveLength(2);
  expect(asked(PA)).toHaveLength(1);
  expect(String(asked(ALONG)[1].text)).toMatch(/^No answer yet/);
  // The first one is gone from the chat.
  expect(sent(ALONG, "deleteMessage").map((m) => m.message_id)).toEqual([asked(ALONG)[0].result_id]);

  await older(p, 15);
  work([{ do: "jobs" }]);
  expect(asked(ALONG)).toHaveLength(3);
  await older(p, 15);
  work([{ do: "jobs" }, { do: "jobs" }, { do: "jobs" }]);
  expect(asked(ALONG)).toHaveLength(3);
  expect(asked(PA)).toHaveLength(2);
  expect(String(asked(PA)[1].text)).toMatch(/^Nobody on the trip has answered this\./);
  await older(p, 60);
  work([{ do: "jobs" }]);
  expect(asked(PA)).toHaveLength(2);
  expect(asked(ALONG)).toHaveLength(3);

  // The buttons of the newest message still work, and the other's go.
  const m = asked(PA)[1];
  const later = buttons(m).find((b) => b.text === "10 min")!.callback_data!;
  work([{ do: "updates", list: [taps(PA, later, m)] }]);
  expect((await row(`SELECT "state" FROM "alerts" WHERE "programmeId" = $1::uuid ORDER BY "createdAt" LIMIT 1`, [p]))[0].state).toBe("answered");
  expect(sent(ALONG, "editMessageText").at(-1)!.message_id).toBe(asked(ALONG)[2].result_id);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = $1::uuid`, [p]);
});

test("the PA's switch is off: still told when nobody answers; with asking again switched off nothing comes", async ({ browser }) => {
  test.setTimeout(400_000);
  await row(`INSERT INTO "alert_recipients" ("alert", "executive", "pa", "along", "driver", "updatedAt") VALUES ('leftYet', false, false, true, true, now())`);
  clearSent();
  const p = await programme("Pa off", 12);
  work([{ do: "jobs" }]);
  expect(asked(ALONG)).toHaveLength(1);
  expect(asked(PA)).toHaveLength(0);
  await older(p, 46);
  work([{ do: "jobs" }]);
  expect(asked(PA)).toHaveLength(1);
  expect(String(asked(PA)[0].text)).toMatch(/^Nobody on the trip has answered this\./);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = $1::uuid`, [p]);

  const ga = await signedInPage(browser, "ga");
  await ga.goto("/settings/alerts");
  const choice = ga.getByLabel(/ask again$/);
  await expect(choice).toHaveValue("2");
  await choice.selectOption("0");
  await ga.locator("form").filter({ has: choice }).getByRole("button", { name: "Save", exact: true }).click();
  await expect(ga.getByText("Saved.")).toBeVisible();
  await ga.close();
  clearSent();
  const q = await programme("Off", 12);
  work([{ do: "jobs" }]);
  await older(q, 60);
  work([{ do: "jobs" }]);
  expect(asked(ALONG)).toHaveLength(1);
  expect(asked(PA)).toHaveLength(0);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = $1::uuid`, [q]);
  await row(`DELETE FROM "alert_recipients"`);
  await row(`DELETE FROM "system_settings" WHERE "key" = 'alerts.askAgain'`);
});

const now = () => Math.floor(Date.now() / 1000);
let u = Date.now() % 1_000_000_000;
const shared = (c: number, messageId: number, lat: number, extra: Record<string, unknown> = {}, from = c) => ({ update_id: u++, message: { message_id: messageId, from: { id: from, language_code: "en" }, chat: { id: c, type: "private" }, date: now(), location: { latitude: lat, longitude: 76.95, live_period: 3600 }, ...extra } });
const moved = (c: number, messageId: number, lat: number, live = true, at = now() + 5) => ({ update_id: u++, edited_message: { message_id: messageId, from: { id: c, language_code: "en" }, chat: { id: c, type: "private" }, date: now() - 60, edit_date: at, location: { latitude: lat, longitude: 76.95, ...(live ? { live_period: 3600 } : {}) } } });

test("live location: only of somebody travelling today, seen after sign-in only, gone when stopped", async ({ browser, baseURL }) => {
  test.setTimeout(400_000);
  const places = () => row(`SELECT * FROM "live_places"`);
  // Another test marks a trip of next year as left today: here that would be leaving the private one.
  await row(`UPDATE "trips" SET "departedAt" = NULL, "arrivedAt" = NULL WHERE "programmeId" IN (SELECT "id" FROM "programmes" WHERE "title" LIKE 'Crew D %')`);
  await programme("Drive", 100);
  clearSent();
  // Not along today, one point only, somebody else's sent on, a stranger: nothing is kept.
  work([{ do: "updates", list: [shared(OTHER, 5, 8.5), shared(ALONG, 6, 8.5, { location: { latitude: 8.5, longitude: 76.95 } }), shared(ALONG, 7, 8.5, { forward_origin: { type: "user" } }), shared(chat(), 8, 8.5), shared(ALONG, 9, 8.5, {}, OTHER)] }]);
  // A later place of the one sent on counts as little.
  const onward = moved(ALONG, 7, 8.5);
  work([{ do: "updates", list: [{ ...onward, edited_message: { ...onward.edited_message, forward_origin: { type: "user" } } }] }]);
  expect(await places()).toHaveLength(0);
  expect(String(sent(OTHER)[0].text)).toContain("not on a journey today");
  expect(sent(ALONG).filter((m) => String(m.text).includes("Share My Live Location"))).toHaveLength(2);

  work([{ do: "updates", list: [shared(ALONG, 20, 8.501), moved(ALONG, 20, 8.502)] }]);
  work([{ do: "updates", list: [moved(ALONG, 20, 8.777, true, now() - 500)] }]);
  const kept = await places();
  expect(kept).toHaveLength(1);
  expect(JSON.stringify(kept)).not.toContain("8.50");
  expect(sent(ALONG).filter((m) => String(m.text).includes("can now see where you are"))).toHaveLength(1);

  const page = await signedInPage(browser, "two");
  const clean = noConsoleErrors(page);
  await page.goto("/?tab=today");
  const link = page.getByRole("link", { name: new RegExp(`Where E2E Goes along ${tag} is now`) }).locator("visible=true");
  await expect(link).toBeVisible();
  expect(await page.content()).not.toContain("8.502");
  const href = (await link.getAttribute("href"))!;
  const go = await page.request.get(href, { maxRedirects: 0 });
  // The newest place; the late, older one did not win.
  expect(go.headers().location).toBe("https://www.google.com/maps/search/?api=1&query=8.502,76.95");
  expect(go.headers()["cache-control"]).toContain("no-store");
  const visitor = await pwRequest.newContext({ baseURL });
  const closed = await visitor.get(href, { maxRedirects: 0 });
  expect(closed.headers().location ?? "").not.toContain("google");
  await visitor.dispose();
  for (const bad of ["x", "00000000-0000-7000-8000-000000000000"]) expect((await page.request.get(`/api/live-place/${bad}`, { maxRedirects: 0 })).headers().location).toBe("/");

  // A private programme from about now: nobody sees where they are, nor through an address opened before.
  const secret = await id(`INSERT INTO "programmes" ("id", "title", "kind", "startsAt", "endsAt", "updatedAt") VALUES (gen_random_uuid(), $1, 'private', now() + interval '60 minutes', now() + interval '120 minutes', now()) RETURNING "id"`, [`E2E T28 secret ${tag}`]);
  await page.reload();
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect(link).toHaveCount(0);
  expect((await page.request.get(href, { maxRedirects: 0 })).headers().location).toBe("/");
  // It goes on longer than planned and nobody marks it: still nothing. An hour after "over" it is shown again.
  await row(`UPDATE "programmes" SET "startsAt" = now() - interval '4 hours', "endsAt" = now() - interval '3 hours' WHERE "id" = $1::uuid`, [secret]);
  await page.reload();
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect(link).toHaveCount(0);
  expect((await page.request.get(href, { maxRedirects: 0 })).headers().location).toBe("/");
  await row(`UPDATE "programmes" SET "overAt" = now() - interval '2 hours' WHERE "id" = $1::uuid`, [secret]);
  await page.reload();
  await expect(link).toBeVisible();
  await row(`DELETE FROM "programmes" WHERE "id" = $1::uuid`, [secret]);
  await page.reload();
  await expect(link).toBeVisible();

  // Stopped: gone at once. Shared again, then taken off the trip: gone with the next round.
  work([{ do: "updates", list: [moved(ALONG, 20, 8.6, false)] }]);
  expect(await places()).toHaveLength(0);
  await page.reload();
  await expect(link).toHaveCount(0);
  work([{ do: "updates", list: [shared(ALONG, 30, 8.7)] }]);
  expect(await places()).toHaveLength(1);
  await row(`DELETE FROM "trip_people" WHERE "personId" = $1::uuid`, [along]);
  work([{ do: "jobs" }]);
  expect(await places()).toHaveLength(0);
  // Along only on a private one: nothing is kept.
  const closedOne = await programme("closed", 200);
  await row(`UPDATE "programmes" SET "kind" = 'private' WHERE "id" = $1::uuid`, [closedOne]);
  work([{ do: "updates", list: [shared(ALONG, 31, 8.7)] }]);
  expect(await places()).toHaveLength(0);
  await row(`DELETE FROM "programmes" WHERE "id" = $1::uuid`, [closedOne]);
  const history = await row(`SELECT "action", concat_ws(' ', "summary", "before"::text, "after"::text) AS "line" FROM "audit_logs" WHERE "action" LIKE 'live.%' AND "entityId" = $1`, [along]);
  expect(history.map((h) => h.action).sort()).toEqual(["live.off", "live.on", "live.on"]);
  for (const h of history) expect(String(h.line)).not.toMatch(/8\.[567]|76\.9/);
  clean();
});

test("live location over midnight: until the journey is over, not because they travel again next day", async () => {
  test.setTimeout(240_000);
  const places = async () => (await row(`SELECT 1 FROM "live_places"`)).length;
  await row(`DELETE FROM "live_places"`);
  // Days no other test uses. The evening one is over at 23:30; the next one is at 10 in the morning.
  const add = async (n: string, from: string, to: string) => {
    const p = String((await row(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, $2::timestamp - interval '330 minutes', $3::timestamp - interval '330 minutes', now()) RETURNING "id"`, [`E2E T28 ${n} ${tag}`, from, to]))[0].id);
    await drivesTo(p, along);
    return p;
  };
  const evening = await add("evening", "2027-08-03 22:30", "2027-08-03 23:30");
  const morning = await add("morning", "2027-08-04 10:00", "2027-08-04 11:00");
  const share = () => row(`INSERT INTO "live_places" ("linkId","messageId","placeSealed","startedAt","seenAt","endsAt") SELECT "id", 77, 'x', '2027-08-03 17:00'::timestamp, '2027-08-03 17:00'::timestamp, '2027-08-04 17:00'::timestamp FROM "telegram_links" WHERE "personId" = $1::uuid`, [along]);
  await share();
  const at = async (utc: string) => {
    work([{ do: "jobs", at: `${utc}Z` }]);
    return places();
  };
  expect(await at("2027-08-03T18:29:00")).toBe(1); // 23:59
  expect(await at("2027-08-03T18:45:00")).toBe(1); // 00:15, on the way home
  expect(await at("2027-08-03T20:00:00")).toBe(1); // 01:30
  expect(await at("2027-08-03T21:05:00")).toBe(0); // 02:35: over, although they travel again in the morning
  // Left at 23:50 for the one in the morning: still on the way there.
  await share();
  await row(`UPDATE "trips" SET "departedAt" = '2027-08-03 18:20'::timestamp WHERE "programmeId" = $1::uuid`, [morning]);
  expect(await at("2027-08-03T21:05:00")).toBe(1);
  // Taken off it: gone.
  await row(`UPDATE "trips" SET "driverId" = NULL, "carChoiceId" = NULL WHERE "programmeId" = $1::uuid`, [morning]);
  await row(`DELETE FROM "car_choices" WHERE "programmeId" = $1::uuid`, [morning]);
  expect(await at("2027-08-03T21:06:00")).toBe(0);
  await row(`DELETE FROM "programmes" WHERE "id" = ANY($1::uuid[])`, [[evening, morning]]);
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND "sendFrom" > now() + interval '30 days'`);
});

test("clearing a chat: chosen on the person's page, only what is over, and only that chat", async ({ browser }) => {
  test.setTimeout(400_000);
  const page = await signedInPage(browser, "two");
  const clean = noConsoleErrors(page);
  await page.goto(`/settings/people/${along}`);
  await page.getByLabel("Clear the Telegram chat").selectOption({ label: "After 1 day" });
  await page.locator("form").filter({ has: page.getByLabel("Clear the Telegram chat") }).getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await row(`SELECT "clearAfter" FROM "telegram_links" WHERE "personId" = $1::uuid`, [along]))[0].clearAfter).toBe("day");
  expect((await row(`SELECT "clearAfter" FROM "telegram_links" WHERE "personId" = $1::uuid`, [other]))[0].clearAfter).toBe("never");

  clearSent();
  const p = await programme("Clear", 12);
  work([{ do: "jobs" }]);
  const question = asked(ALONG)[0];
  work([{ do: "updates", list: [says(ALONG, "hello"), says(OTHER, "hello")] }]);
  // What was typed and the answer to it, by number; nothing of a chat that is not cleared.
  expect(await row(`SELECT 1 FROM "telegram_messages" WHERE "chatId" = $1`, [String(ALONG)])).toHaveLength(2);
  expect(await row(`SELECT 1 FROM "telegram_messages" WHERE "chatId" = $1`, [String(OTHER)])).toHaveLength(0);

  await row(`UPDATE "telegram_messages" SET "at" = "at" - interval '25 hours'`);
  await row(`UPDATE "alert_deliveries" SET "sentAt" = "sentAt" - interval '25 hours', "askedAgain" = 9 WHERE "messageId" = $1`, [question.result_id]);
  work([{ do: "jobs" }]);
  // The open question stays, the rest goes.
  expect(sent(ALONG, "deleteMessages")).toHaveLength(1);
  expect(sent(ALONG, "deleteMessages")[0].message_ids).not.toContain(question.result_id);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = $1::uuid`, [p]);
  work([{ do: "jobs" }, { do: "jobs" }]);
  expect(sent(ALONG, "deleteMessages")).toHaveLength(2);
  expect(sent(ALONG, "deleteMessages")[1].message_ids).toEqual([question.result_id]);
  for (const c of [PA, OTHER]) expect(sent(c, "deleteMessages")).toHaveLength(0);
  // The app keeps the record.
  expect(await row(`SELECT 1 FROM "alerts" WHERE "programmeId" = $1::uuid`, [p])).toHaveLength(1);
  clean();
});
