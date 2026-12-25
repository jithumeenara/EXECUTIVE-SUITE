import { expect, request as pwRequest, test } from "@playwright/test";
import { query, signedInPage } from "./helpers";

// Attack tests for the travel actions, against the local test server only. A real "OK" from the
// sheet is captured and sent again (the answer carries the refusal key; the browser words it): with no login, with a person who is not a driver as driver,
// with a stale version, with too many people, with text that is not an id, and to a programme
// that is not on the schedule. None of them may change anything.

const tag = Math.random().toString(36).slice(2, 8);
const off = 700 + Math.floor(Math.random() * 300);
const ist = (o: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + o * 86_400_000));
const row = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => query<T>(sql, p);
const person = async (name: string, role: string) =>
  (await row<{ id: string }>(`INSERT INTO "people" ("id", "name", "role", "updatedAt") VALUES (uuidv7(), $1, $2, now()) RETURNING "id"`, [name, role]))[0].id;
const programme = async (title: string, day: string, invitation: string | null = null) =>
  (await row<{ id: string }>(`INSERT INTO "programmes" ("id", "title", "startsAt", "endsAt", "invitation", "updatedAt") VALUES (uuidv7(), $1, $2::timestamptz, $3::timestamptz, $4, now()) RETURNING "id"`, [title, `${day}T10:00:00+05:30`, `${day}T11:00:00+05:30`, invitation]))[0].id;

test("travel actions refuse a visitor, a non-driver, a stale sheet, too many people and bad ids", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const day = ist(off);
  const driverId = await person(`E2E Atk driver ${tag}`, "driver");
  const gunmanId = await person(`E2E Atk gunman ${tag}`, "gunman");
  const pid = await programme(`E2E Atk visit ${tag}`, day);
  const invitationId = await programme(`E2E Atk invitation ${tag}`, day, "open");

  // A real save from the sheet, captured.
  const page = await signedInPage(browser, "one");
  await page.goto(`/programmes/${pid}?tab=travel`);
  await page.getByRole("button", { name: "Change the driver, vehicle and people going along" }).click();
  const sheet = page.getByRole("dialog", { name: "Travel and people" });
  await sheet.getByRole("radio", { name: `E2E Atk driver ${tag}` }).check();
  const [req] = await Promise.all([page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]), sheet.getByRole("button", { name: "OK" }).click()]);
  await expect(sheet).toBeHidden();
  const body = req.postDataBuffer()!.toString("latin1");
  expect(body).toContain(driverId);
  const trip = async () => (await row<{ driverId: string | null; version: number }>(`SELECT "driverId", "version" FROM "trips" WHERE "programmeId" = $1::uuid`, [pid]))[0];
  expect(await trip()).toEqual({ driverId, version: 1 });
  const audits = async () => (await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'trip.save'`, [pid])).length;
  expect(await audits()).toBe(1);

  // The sheet's fields as posted (React puts a prefix such as "1_" before each name).
  const boundary = /boundary=(.+)$/.exec(req.headers()["content-type"])![1];
  const fields: [string, string][] = body
    .split(`--${boundary}`)
    .map((part) => /name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/.exec(part))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => [m[1], m[2]]);
  const prefix = fields.find(([n]) => n.endsWith("programmeId"))![0].replace(/programmeId$/, "");
  const key = (k: string) => fields.find(([n]) => n === prefix + k)?.[0] ?? prefix + k;
  expect(fields.find(([n]) => n === key("driver"))![1]).toBe(driverId);
  /** The same request with some fields changed (a value of null drops the field). */
  const changed = (over: Record<string, string | string[] | null>) => {
    const out = new FormData();
    for (const [n, v] of fields) {
      const short = Object.keys(over).find((k) => n === key(k));
      if (!short) out.append(n, v);
    }
    for (const [k, v] of Object.entries(over)) for (const x of v === null ? [] : Array.isArray(v) ? v : [v]) out.append(key(k), x);
    // The server reads the fields in order and the root field "0" must come after the others.
    const root = out.get("0")!;
    out.delete("0");
    out.append("0", root);
    return out;
  };
  const headers = { "next-action": req.headers()["next-action"], origin: baseURL!, accept: "text/x-component" };
  const signedIn = page.context().request;
  const visitor = await pwRequest.newContext({ baseURL });
  const send = async (ctx: typeof signedIn, form: FormData) => {
    const r = await ctx.post(`/programmes/${pid}`, { headers, multipart: form });
    expect(r.status()).toBeLessThan(500);
    return r.text();
  };
  /** The action's own answer in the reply (the reply also carries the page's word list). */
  const said = (text: string, say: string) => expect(text).toMatch(new RegExp(`"ok":false,"say":"${say}"`));

  // 1. No login, with the version now saved and a valid shape: refused, nothing changes.
  const t1 = await send(visitor, changed({ version: "1", driver: gunmanId }));
  expect(t1).not.toMatch(/"ok":true/);
  expect(await trip()).toEqual({ driverId, version: 1 });

  // 2. Signed in, a gunman as driver: refused.
  said(await send(signedIn, changed({ version: "1", driver: gunmanId })), "tripChoiceGone");
  expect(await trip()).toEqual({ driverId, version: 1 });

  // 3. The old sheet again (version 0): refused as stale.
  said(await send(signedIn, changed({})), "stale");
  expect(await trip()).toEqual({ driverId, version: 1 });

  // 4. Text that is not an id, as the programme and as a person.
  said(await send(signedIn, changed({ version: "1", programmeId: "1' OR '1'='1" })), "invalid");
  said(await send(signedIn, changed({ version: "1", driver: "x'); DROP TABLE trips; --" })), "invalid");
  expect(await trip()).toEqual({ driverId, version: 1 });

  // 5. An invitation not on the schedule cannot get a trip.
  said(await send(signedIn, changed({ programmeId: invitationId })), "tripNotLive");
  expect(await row(`SELECT 1 FROM "trips" WHERE "programmeId" = $1::uuid`, [invitationId])).toHaveLength(0);

  // 6. Twenty-one people going along is refused.
  const many = Array.from({ length: 21 }, (_, i) => `0193f6a0-0000-7000-8000-${String(i).padStart(12, "0")}`);
  said(await send(signedIn, changed({ version: "1", people: many })), "tooManyAlong");
  expect(await trip()).toEqual({ driverId, version: 1 });

  // The same valid request, signed in, does save: the refusals above are not a broken replay.
  // ("Day" when another test left a programme on this random day: it is saved for the rest of the day.)
  expect(await send(signedIn, changed({ version: "1", driver: null }))).toMatch(/"ok":true,"say":"tripSaved(Day)?"/);
  expect(await trip()).toEqual({ driverId: null, version: 2 });

  // Only the two real saves wrote a history line.
  expect(await audits()).toBe(2);
  await visitor.dispose();
});
