import { expect, request as pwRequest, test, type Request } from "@playwright/test";
import { query, signedInPage } from "./helpers";

// Attack tests for the long-trip actions (saveLeg, removeLeg), against the local test server
// only. A real save and a real remove are captured and sent again: with no login, from an old
// page, with text that is not an id, with a switched-off pickup person, to an invitation, past
// 20 legs, and against a leg of another programme. None of them may change anything; the ticket
// never reaches the audit log.

const tag = Math.random().toString(36).slice(2, 8);
const off = 700 + Math.floor(Math.random() * 300);
const ist = (o: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + o * 86_400_000));
const row = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => query<T>(sql, p);
const programme = async (title: string, day: string, invitation: string | null = null) =>
  (await row<{ id: string }>(`INSERT INTO "programmes" ("id", "title", "startsAt", "endsAt", "invitation", "updatedAt") VALUES (uuidv7(), $1, $2::timestamptz, $3::timestamptz, $4, now()) RETURNING "id"`, [title, `${day}T15:00:00+05:30`, `${day}T16:00:00+05:30`, invitation]))[0].id;

/** The fields of a captured Server Action request, and a way to send it again with changes. */
function replay(req: Request) {
  const body = req.postDataBuffer()!.toString("latin1");
  const boundary = /boundary=(.+)$/.exec(req.headers()["content-type"])![1];
  const fields: [string, string][] = body
    .split(`--${boundary}`)
    .map((part) => /name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/.exec(part))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => [m[1], m[2]]);
  const prefix = fields.find(([n]) => n.endsWith("programmeId"))![0].replace(/programmeId$/, "");
  const key = (k: string) => fields.find(([n]) => n === prefix + k)?.[0] ?? prefix + k;
  return (over: Record<string, string | null>) => {
    const out = new FormData();
    for (const [n, v] of fields) if (!Object.keys(over).some((k) => n === key(k))) out.append(n, v);
    for (const [k, v] of Object.entries(over)) if (v !== null) out.append(key(k), v);
    // The root field "0" must come after the others.
    const root = out.get("0")!;
    out.delete("0");
    out.append("0", root);
    return out;
  };
}

test("long-trip actions refuse a visitor, an old page, bad ids, a switched-off person, an invitation, a 21st leg and another programme's leg", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const day = ist(off);
  const pid = await programme(`E2E Atk flight ${tag}`, day);
  const otherId = await programme(`E2E Atk other ${tag}`, day);
  const invitationId = await programme(`E2E Atk leg invitation ${tag}`, day, "open");
  const offPerson = (await row<{ id: string }>(`INSERT INTO "people" ("id", "name", "role", "active", "updatedAt") VALUES (uuidv7(), $1, 'staff', false, now()) RETURNING "id"`, [`E2E Atk off ${tag}`]))[0].id;
  const ticket = `TK${tag.toUpperCase()}`;

  // A real save from the sheet, captured.
  const page = await signedInPage(browser, "one");
  await page.goto(`/programmes/${pid}/trip`);
  await page.getByRole("button", { name: "+ Add a leg" }).click();
  const sheet = page.getByRole("dialog", { name: "Add a leg" });
  await sheet.getByLabel("From", { exact: true }).fill("Kochi");
  await sheet.getByLabel("To", { exact: true }).fill("Delhi");
  await sheet.getByLabel("Leaves", { exact: true }).fill(`${day}T08:00`);
  await sheet.getByLabel("Arrives", { exact: true }).fill(`${day}T11:00`);
  await sheet.getByLabel("PNR / ticket number").fill(ticket);
  const [req] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]), sheet.getByRole("button", { name: "Save" }).click()]);
  await expect(sheet).toBeHidden();
  const legs = async (programmeId = pid) =>
    (await row<{ id: string; toText: string }>(`SELECT l."id", l."toText" FROM "trip_legs" l JOIN "trips" t ON t."id" = l."tripId" WHERE t."programmeId" = $1::uuid ORDER BY l."position"`, [programmeId])).map((l) => l.toText);
  const version = async () => (await row<{ version: number }>(`SELECT "version" FROM "trips" WHERE "programmeId" = $1::uuid`, [pid]))[0]?.version;
  expect(await legs()).toEqual(["Delhi"]);
  const v1 = await version();

  const changed = replay(req);
  const headers = { "next-action": req.headers()["next-action"], origin: baseURL!, accept: "text/x-component" };
  const signedIn = page.context().request;
  const visitor = await pwRequest.newContext({ baseURL });
  const send = async (ctx: typeof signedIn, form: FormData) => {
    const r = await ctx.post(`/programmes/${pid}/trip`, { headers, multipart: form });
    expect(r.status()).toBeLessThan(500);
    return r.text();
  };
  const said = (text: string, say: string) => expect(text).toMatch(new RegExp(`"ok":false,"say":"${say}"`));

  // 1. No login: refused, nothing added.
  expect(await send(visitor, changed({ version: String(v1), to: "Visitor" }))).not.toMatch(/"ok":true/);
  // 2. The old page (version 0 = before the first leg): stale.
  said(await send(signedIn, changed({ to: "Stale" })), "stale");
  // 3. Text that is not an id.
  said(await send(signedIn, changed({ version: String(v1), programmeId: "1' OR '1'='1" })), "invalid");
  said(await send(signedIn, changed({ version: String(v1), legId: "../../etc" })), "invalid");
  said(await send(signedIn, changed({ version: String(v1), pickupPerson: "x'); DROP TABLE trip_legs; --" })), "invalid");
  // 4. A switched-off person as pickup.
  said(await send(signedIn, changed({ version: String(v1), pickupPerson: offPerson })), "tripChoiceGone");
  // 5. An invitation not on the schedule.
  said(await send(signedIn, changed({ programmeId: invitationId, version: "0" })), "tripNotLive");
  expect(await row(`SELECT 1 FROM "trips" WHERE "programmeId" = $1::uuid`, [invitationId])).toHaveLength(0);
  expect(await legs()).toEqual(["Delhi"]);
  expect(await version()).toBe(v1);

  // 6. A leg of another programme cannot be changed through this one.
  const otherTrip = (await row<{ id: string }>(`INSERT INTO "trips" ("id", "programmeId", "kind", "updatedAt") VALUES (uuidv7(), $1::uuid, 'long', now()) RETURNING "id"`, [otherId]))[0].id;
  const otherLeg = (
    await row<{ id: string }>(
      `INSERT INTO "trip_legs" ("id", "tripId", "position", "mode", "fromText", "toText", "departsAt", "arrivesAt", "updatedAt") VALUES (uuidv7(), $1::uuid, 1, 'train', 'A', 'Other', $2::timestamptz, $3::timestamptz, now()) RETURNING "id"`,
      [otherTrip, `${day}T06:00:00+05:30`, `${day}T07:00:00+05:30`],
    )
  )[0].id;
  said(await send(signedIn, changed({ version: String(v1), legId: otherLeg, to: "Hijacked" })), "gone");
  expect(await legs(otherId)).toEqual(["Other"]);

  // 7. Past 20 legs.
  const tripId = (await row<{ id: string }>(`SELECT "id" FROM "trips" WHERE "programmeId" = $1::uuid`, [pid]))[0].id;
  for (let pos = 2; pos <= 20; pos++)
    await row(`INSERT INTO "trip_legs" ("id", "tripId", "position", "mode", "fromText", "toText", "departsAt", "arrivesAt", "updatedAt") VALUES (uuidv7(), $1::uuid, $2, 'car', 'X', $3, $4::timestamptz, $5::timestamptz, now())`, [
      tripId,
      pos,
      `Filler ${pos}`,
      `${day}T17:00:00+05:30`,
      `${day}T18:00:00+05:30`,
    ]);
  said(await send(signedIn, changed({ version: String(v1), to: "Twenty-one" })), "tooManyLegs");
  expect((await legs()).length).toBe(20);
  await row(`DELETE FROM "trip_legs" WHERE "tripId" = $1::uuid AND "toText" LIKE 'Filler %'`, [tripId]);

  // The same request, valid, does save: the refusals above are not a broken replay.
  expect(await send(signedIn, changed({ version: String(v1), to: "Agra" }))).toMatch(/"ok":true,"say":"legSaved"/);
  expect(await legs()).toEqual(["Delhi", "Agra"]);

  // A pickup person switched off later stays on the leg they are on: the leg can still be changed.
  const firstLeg = (await row<{ id: string }>(`SELECT "id" FROM "trip_legs" WHERE "tripId" = $1::uuid AND "toText" = $2`, [tripId, "Delhi"]))[0].id;
  const helper = (await row<{ id: string }>(`INSERT INTO "people" ("id", "name", "role", "updatedAt") VALUES (uuidv7(), $1, 'staff', now()) RETURNING "id"`, [`E2E Atk helper ${tag}`]))[0].id;
  expect(await send(signedIn, changed({ version: String(await version()), legId: firstLeg, to: "Delhi", pickupPerson: helper }))).toMatch(/"ok":true,"say":"legSaved"/);
  await row(`UPDATE "people" SET "active" = false WHERE "id" = $1::uuid`, [helper]);
  expect(await send(signedIn, changed({ version: String(await version()), legId: firstLeg, to: "Delhi", pickupPerson: helper, note: "Gate 4" }))).toMatch(/"ok":true,"say":"legSaved"/);
  // A switched-off person is still refused for another leg.
  said(await send(signedIn, changed({ version: String(await version()), to: "Jaipur", pickupPerson: helper })), "tripChoiceGone");
  const change = await row<{ before: unknown }>(`SELECT "before" FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'trip.leg.change' ORDER BY "createdAt" DESC LIMIT 1`, [pid]);
  expect(change[0].before).toMatchObject({ to: "Delhi", ticket: "given", pickup: helper });

  // removeLeg: capture a real remove, then try it on the other programme's leg and as a visitor.
  await page.reload();
  await page.locator(".leg-card:visible").filter({ hasText: "Agra" }).getByRole("button", { name: "Change this leg" }).click();
  const rm = page.getByRole("dialog", { name: "Change this leg" });
  await rm.getByRole("button", { name: "Remove this leg" }).click();
  const [rreq] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]), rm.getByRole("button", { name: "Remove", exact: true }).click()]);
  await expect(page.locator(".leg-card:visible")).toHaveCount(1);
  expect(await legs()).toEqual(["Delhi"]);
  const remove = replay(rreq);
  const rheaders = { ...headers, "next-action": rreq.headers()["next-action"] };
  const rsend = async (ctx: typeof signedIn, form: FormData) => (await ctx.post(`/programmes/${pid}/trip`, { headers: rheaders, multipart: form })).text();
  const v = String(await version());
  await rsend(signedIn, remove({ version: v, legId: otherLeg }));
  expect(await legs(otherId)).toEqual(["Other"]);
  const delhi = (await row<{ id: string }>(`SELECT l."id" FROM "trip_legs" l WHERE l."tripId" = $1::uuid`, [tripId]))[0].id;
  expect(await rsend(visitor, remove({ version: v, legId: delhi }))).not.toMatch(/"ok":true/);
  said(await rsend(signedIn, remove({ version: "0", legId: delhi })), "stale");
  expect(await legs()).toEqual(["Delhi"]);

  // The ticket never reached the history.
  const lines = await row<{ line: string }>(`SELECT a::text AS "line" FROM "audit_logs" a WHERE a."entityId" = $1`, [pid]);
  expect(lines.length).toBe(5);
  for (const l of lines) expect(l.line).not.toContain(ticket);
  await visitor.dispose();
});
