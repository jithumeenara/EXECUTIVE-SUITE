import { expect, request as pwRequest, test, type Request } from "@playwright/test";
import { query, signedInPage } from "./helpers";

// Attack tests for the flights and trains (tickets/actions.ts), against the local test server only. A real
// save, ride and delete are captured and sent again: with no login, from an old page, with text that is not
// an id, with a switched-off driver, to an invitation, past 20 legs, with a file that is not one. None may
// change anything; the ticket never reaches the history, and its file opens after sign-in only.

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
  const prefix = fields.find(([n]) => /(?:programmeId|_id|\d_version)$/.test(n))![0].replace(/(programmeId|id|version)$/, "");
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

test("ticket actions refuse a visitor, an old page, bad ids, a switched-off driver, an invitation, a 21st leg and a bad file", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const day = ist(off);
  const pid = await programme(`E2E Atk flight ${tag}`, day);
  const invitationId = await programme(`E2E Atk leg invitation ${tag}`, day, "open");
  const person = async (active: boolean) => (await row<{ id: string }>(`INSERT INTO "people" ("id", "name", "role", "active", "updatedAt") VALUES (uuidv7(), $1, 'staff', $2, now()) RETURNING "id"`, [`E2E Atk ${active} ${tag}`, active]))[0].id;
  const offPerson = await person(false);
  const ticket = `TK${tag.toUpperCase()}`;
  const page = await signedInPage(browser, "one");
  const signedIn = page.context().request;
  const visitor = await pwRequest.newContext({ baseURL });
  const said = (text: string, say: string) => expect(text).toMatch(new RegExp(`"ok":false,"say":"${say}"`));
  /** What a tap sends, and a way to send it again. */
  const capture = async (tap: () => Promise<void>) => {
    const url = new URL(page.url()).pathname;
    const [req] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]), tap()]);
    const form = replay(req);
    const headers = { "next-action": req.headers()["next-action"], origin: baseURL!, accept: "text/x-component" };
    return async (ctx: typeof signedIn, over: Record<string, string | null>, file?: File) => {
      const multipart = form(over);
      if (file) {
        const key = [...multipart.keys()].find((k) => k.endsWith("programmeId"))!.replace(/programmeId$/, "file");
        const root = multipart.get("0")!;
        multipart.delete("0");
        multipart.delete(key);
        multipart.append(key, file);
        multipart.append("0", root);
      }
      const r = await ctx.post(url, { headers, multipart, maxRedirects: 0 });
      expect(r.status()).toBeLessThan(500);
      return r.text();
    };
  };
  const legs = async () => row<{ id: string; toText: string; version: number; fileKey: string | null }>(`SELECT l."id", l."toText", l."version", l."fileKey" FROM "trip_legs" l JOIN "trips" t ON t."id" = l."tripId" WHERE t."programmeId" = $1::uuid ORDER BY l."position"`, [pid]);
  const names = async () => (await legs()).map((l) => l.toText);

  // A real save, with the ticket's picture.
  await page.goto(`/programmes/${pid}/trip?add=flight`);
  const sheet = page.getByRole("dialog", { name: "Add the way there" });
  await sheet.getByLabel("From", { exact: true }).fill("Kochi");
  await sheet.getByLabel("To", { exact: true }).fill("Delhi");
  await sheet.getByLabel("Leaves at", { exact: true }).fill("08:00");
  await sheet.getByLabel("Arrives at", { exact: true }).fill("11:00");
  await sheet.getByLabel("PNR / ticket number").fill(ticket);
  const send = await capture(() => sheet.getByRole("button", { name: "Save" }).click());
  await expect(sheet).toBeHidden();
  expect(await names()).toEqual(["Delhi"]);

  // 1. No login; the same one again (kept once); text that is not an id; an invitation not on the schedule.
  expect(await send(visitor, { to: "Visitor" })).not.toMatch(/"ok":true/);
  await send(signedIn, {});
  said(await send(signedIn, { programmeId: "1' OR '1'='1" }), "invalid");
  said(await send(signedIn, { legId: "../../etc" }), "invalid");
  said(await send(signedIn, { programmeId: invitationId }), "tripNotLive");
  // 2. A change from an old page.
  const first = (await legs())[0];
  said(await send(signedIn, { legId: first.id, version: String(first.version - 1), to: "Stale" }), "stale");
  // 3. A file that only says it is a picture; nothing of it is kept.
  const bad = await send(signedIn, { to: "BadFile" }, new File(["<html><script>alert(1)</script></html>"], "ticket.jpg", { type: "image/jpeg" }));
  expect(bad).toMatch(/"ok":false/);
  expect(await names()).toEqual(["Delhi"]);
  // 4. A map link that leads inside is refused.
  expect(await send(signedIn, { to: "Inside", toLink: "http://127.0.0.1:5434/" })).toMatch(/"ok":false/);
  // 5. A real picture is kept, opens after sign-in only, and never as a page.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  expect(await send(signedIn, { legId: first.id, version: String(first.version), to: "Delhi" }, new File([png], "ticket.png", { type: "image/png" }))).toMatch(/"ok":true/);
  expect((await legs())[0].fileKey).not.toBeNull();
  const opened = await signedIn.get(`/api/files/${first.id}`);
  expect(opened.status()).toBe(200);
  expect(opened.headers()["content-security-policy"]).toContain("sandbox");
  expect(opened.headers()["x-content-type-options"]).toBe("nosniff");
  expect((await visitor.get(`/api/files/${first.id}`, { maxRedirects: 0 })).status()).not.toBe(200);

  // 6. Past 20 legs.
  const tripId = (await row<{ id: string }>(`SELECT "id" FROM "trips" WHERE "programmeId" = $1::uuid`, [pid]))[0].id;
  for (let pos = 2; pos <= 20; pos++) await row(`INSERT INTO "trip_legs" ("id", "tripId", "position", "mode", "fromText", "toText", "departsAt", "arrivesAt", "updatedAt") VALUES (uuidv7(), $1::uuid, $2, 'car', 'X', $3, $4::timestamptz, $5::timestamptz, now())`, [tripId, pos, `Filler ${pos}`, `${day}T17:00:00+05:30`, `${day}T18:00:00+05:30`]);
  said(await send(signedIn, { to: "Twenty-one" }), "tooManyLegs");
  await row(`DELETE FROM "trip_legs" WHERE "tripId" = $1::uuid AND "toText" LIKE 'Filler %'`, [tripId]);
  // The same request, valid, does save: the refusals above are not a broken replay.
  expect(await send(signedIn, { to: "Agra" })).toMatch(/"ok":true,"say":"legSaved"/);
  expect(await names()).toEqual(["Delhi", "Agra"]);

  // 7. The vehicle there: a switched-off driver, a bad phone, a visitor, an old page.
  await page.goto(`/tickets/${first.id}`);
  await page.getByRole("button", { name: "Add the vehicle there" }).click();
  const ride = page.getByRole("dialog", { name: "Vehicle there" });
  await ride.getByRole("radio", { name: "Organisers" }).check();
  const sendRide = await capture(() => ride.getByRole("button", { name: "Save" }).click());
  await expect(ride).toBeHidden();
  const v = async () => String((await legs())[0].version);
  said(await sendRide(signedIn, { version: await v(), driverId: offPerson }), "tripChoiceGone");
  said(await sendRide(signedIn, { version: await v(), driverId: "x'); DROP TABLE trip_legs; --" }), "invalid");
  said(await sendRide(signedIn, { version: await v(), driver: "X", driverPhone: "<script>" }), "phoneInvalid");
  said(await sendRide(signedIn, { version: "1", driver: "Old" }), "stale");
  expect(await sendRide(visitor, { version: await v(), driver: "Visitor" })).not.toMatch(/"ok":true/);
  expect(await row(`SELECT 1 FROM "trip_legs" WHERE "id" = $1::uuid AND "pickupName" IS NULL AND "pickupPersonId" IS NULL`, [first.id])).toHaveLength(1);

  // 8. Deleting: the visitor and the old page change nothing; the file goes with it.
  const second = (await legs())[1];
  await page.goto(`/tickets/${second.id}`);
  await page.getByRole("button", { name: "Delete this journey" }).click();
  const drop = await capture(() => page.getByRole("alertdialog").getByRole("button", { name: "OK" }).click());
  await expect.poll(names).toEqual(["Delhi"]);
  expect(await drop(visitor, { id: first.id, version: await v() })).not.toMatch(/"ok":true/);
  said(await drop(signedIn, { id: first.id, version: "1" }), "stale");
  expect(await names()).toEqual(["Delhi"]);
  await drop(signedIn, { id: first.id, version: await v() });
  expect(await names()).toEqual([]);
  expect((await signedIn.get(`/api/files/${first.id}`)).status()).toBe(404);

  // The ticket never reached the history.
  const lines = await row<{ line: string }>(`SELECT a::text AS "line" FROM "audit_logs" a WHERE a."entityId" = $1`, [pid]);
  expect(lines.length).toBeGreaterThan(4);
  for (const l of lines) expect(l.line).not.toContain(ticket);
  await visitor.dispose();
});
