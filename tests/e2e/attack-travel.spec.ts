import { expect, request as pwRequest, test, type Request } from "@playwright/test";
import { actionIds, query, signedInPage } from "./helpers";

// Attack tests for the travel actions (car, people along, distance, break), against the local test
// server only. A real "Save" of the car sheet is captured; the same request is then sent to each action
// (the answer carries the refusal key; the browser words it): with no login, with a person who is not a
// driver, with a stale version, with too many people, with text that is not an id, with values the page
// never offers, and to a programme that is not on the schedule. None of them may change anything.

const tag = Math.random().toString(36).slice(2, 8);
const off = 700 + Math.floor(Math.random() * 300);
const ist = (o: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + o * 86_400_000));
const row = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => query<T>(sql, p);
const person = async (name: string, role: string) =>
  (await row<{ id: string }>(`INSERT INTO "people" ("id", "name", "role", "updatedAt") VALUES (uuidv7(), $1, $2, now()) RETURNING "id"`, [name, role]))[0].id;
const programme = async (title: string, day: string, invitation: string | null = null) =>
  (await row<{ id: string }>(`INSERT INTO "programmes" ("id", "title", "startsAt", "endsAt", "invitation", "updatedAt") VALUES (uuidv7(), $1, $2::timestamptz, $3::timestamptz, $4, now()) RETURNING "id"`, [title, `${day}T10:00:00+05:30`, `${day}T11:00:00+05:30`, invitation]))[0].id;
const NAMES = ["saveCar", "stopCar", "planBreak", "sayBreak", "saveTrip", "saveAlong"] as const;
type Name = (typeof NAMES)[number];

test("travel actions refuse a visitor, a non-driver, a stale sheet, too many people and bad ids", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const day = ist(off);
  const driverId = await person(`E2E Atk driver ${tag}`, "driver");
  const gunmanId = await person(`E2E Atk gunman ${tag}`, "gunman");
  const pid = await programme(`E2E Atk visit ${tag}`, day);
  const invitationId = await programme(`E2E Atk invitation ${tag}`, day, "open");

  // A real save from the car sheet, captured.
  const page = await signedInPage(browser, "one");
  await page.goto(`/programmes/${pid}`);
  await page.getByRole("button", { name: /^Change the car/ }).click();
  const sheet = page.getByRole("dialog", { name: "Car" });
  await sheet.getByRole("radio", { name: "Driver", exact: true }).check();
  await sheet.getByRole("radio", { name: `E2E Atk driver ${tag}` }).check();
  const isAction = (r: Request) => r.method() === "POST" && !!r.headers()["next-action"];
  const [req] = await Promise.all([page.waitForRequest(isAction), sheet.getByRole("button", { name: "Save" }).click()]);
  await expect(sheet).toBeHidden();
  const body = req.postDataBuffer()!.toString("latin1");
  expect(body).toContain(driverId);
  const root = /name="0"\r\n\r\n([\s\S]*?)\r\n--/.exec(body)![1];
  const prefix = /name="([^"]*)programmeId"/.exec(body)![1];

  const state = async () => ({
    trip: (await row(`SELECT "driverId", "vehicleId", "version", "ownKm", "breakMinutes", "breakTaken" FROM "trips" WHERE "programmeId" = $1::uuid`, [pid]))[0],
    choices: await row(`SELECT "id", "untilAt"::text AS "u" FROM "car_choices" ORDER BY "id"`),
    along: await row(`SELECT x."personId" FROM "trip_people" x JOIN "trips" t ON t."id" = x."tripId" WHERE t."programmeId" = $1::uuid`, [pid]),
    audits: (await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = ANY($1)`, [[pid, invitationId, day]])).length,
  });
  const before = await state();
  expect(before.trip).toMatchObject({ driverId });
  expect(before.audits).toBe(1);
  const newest = (await row<{ id: string }>(`SELECT "id" FROM "car_choices" WHERE "programmeId" = $1::uuid`, [pid]))[0].id;

  // The page that offers a break is built when it is first opened.
  await page.goto(`/calendar/${day}`);
  const ids = actionIds(process.env.NEXT_DIST_DIR ?? ".next-e2e");
  for (const n of NAMES) expect(ids.has(n), n).toBe(true);
  const signedIn = page.context().request;
  const visitor = await pwRequest.newContext({ baseURL });
  const good: Record<Name, Record<string, string | string[]>> = {
    saveCar: { programmeId: pid, version: newest, kind: "list", driver: driverId, vehicle: "", words: "", span: "only" },
    stopCar: { id: newest, day },
    planBreak: { programmeId: pid, version: String(before.trip.version), minutes: "30", kind: "tea", place: "", when: "way" },
    sayBreak: { programmeId: pid, minutes: "15" },
    saveTrip: { programmeId: pid, version: String(before.trip.version), km: "12", minutes: "", start: "stay" },
    saveAlong: { programmeId: pid, was: "", people: gunmanId },
  };
  const send = async (ctx: typeof signedIn, name: Name, over: Record<string, string | string[]> = {}) => {
    const form = new FormData();
    for (const [k, v] of Object.entries({ ...good[name], ...over })) for (const x of Array.isArray(v) ? v : [v]) form.append(prefix + k, x);
    // The server reads the fields in order and the root field "0" must come after the others.
    form.append("0", root);
    const r = await ctx.post(`/programmes/${pid}`, { headers: { "next-action": ids.get(name)!, origin: baseURL!, accept: "text/x-component" }, multipart: form, maxRedirects: 0 });
    expect(r.status(), name).toBeLessThan(500);
    const text = await r.text();
    // The action itself must have answered: an unknown id would prove nothing.
    expect(text, name).not.toContain("Server Action unavailable");
    return text;
  };
  /** The action's own answer in the reply (the reply also carries the page's word list). */
  const said = (text: string, say: string) => expect(text).toMatch(new RegExp(`"ok":false,"say":"${say}"`));

  // 1. No login, with values that would count: refused, nothing changes.
  for (const n of NAMES) expect(await send(visitor, n), n).not.toMatch(/"ok":true/);
  expect(await state()).toEqual(before);

  // 2. Text that is not an id.
  const evil = "1' OR '1'='1";
  for (const n of ["saveCar", "planBreak", "sayBreak", "saveTrip", "saveAlong"] as const) said(await send(signedIn, n, { programmeId: evil }), "invalid");
  said(await send(signedIn, "stopCar", { id: evil }), "invalid");
  said(await send(signedIn, "stopCar", { day: "2027-13-45" }), "invalid");
  expect(await send(signedIn, "saveCar", { driver: "x'); DROP TABLE trips; --" })).toMatch(/"ok":false/);

  // 3. The car: a gunman or somebody unknown as driver, a stale sheet, a kind nobody offers, words without end, a last day in the past or years ahead.
  said(await send(signedIn, "saveCar", { driver: gunmanId }), "tripChoiceGone");
  said(await send(signedIn, "saveCar", { driver: "", vehicle: "0193f6a0-0000-7000-8000-000000000001" }), "tripChoiceGone");
  said(await send(signedIn, "saveCar", { version: "", kind: "none", driver: "" }), "stale");
  const bad: Record<string, string>[] = [{ kind: "steal" }, { kind: "other", driver: "", words: "x".repeat(400) }, { kind: "other", driver: "", words: "  " }, { kind: "list", driver: "", vehicle: "" }];
  for (const over of bad) expect(await send(signedIn, "saveCar", over)).toMatch(/"ok":false/);
  for (const until of [ist(off - 1), ist(off + 400), "soon"]) said(await send(signedIn, "saveCar", { programmeId: "", day, span: "until", until }), "carUntil");
  said(await send(signedIn, "saveCar", { programmeId: "", day: ist(-3), span: "today" }), "dayOver");
  said(await send(signedIn, "saveCar", { programmeId: invitationId, version: "" }), "tripNotLive");
  // One programme's own choice is no stand-in to stop.
  await row(`UPDATE "car_choices" SET "onlyHere" = true WHERE "id" = $1::uuid`, [newest]);
  said(await send(signedIn, "stopCar"), "gone");

  // 4. A break: no length, one that is too long, a kind nobody offers, a stale sheet, and one said before they left.
  for (const minutes of ["0", "4", "999", "-30", "1e3"]) said(await send(signedIn, "planBreak", { minutes }), "breakLength");
  said(await send(signedIn, "planBreak", { kind: "party" }), "invalid");
  said(await send(signedIn, "planBreak", { place: "x".repeat(200) }), "invalid");
  said(await send(signedIn, "planBreak", { version: "99" }), "stale");
  said(await send(signedIn, "planBreak", { programmeId: invitationId, version: "0" }), "tripNotLive");
  said(await send(signedIn, "sayBreak"), "breakTooLate");
  said(await send(signedIn, "sayBreak", { minutes: "0" }), "breakLength");

  // 5. The distance and the people along.
  said(await send(signedIn, "saveTrip", { version: "99" }), "stale");
  said(await send(signedIn, "saveTrip", { programmeId: invitationId, version: "0" }), "tripNotLive");
  said(await send(signedIn, "saveAlong", { was: driverId }), "stale");
  said(await send(signedIn, "saveAlong", { people: "0193f6a0-0000-7000-8000-000000000001" }), "tripChoiceGone");
  const many = Array.from({ length: 21 }, (_, i) => `0193f6a0-0000-7000-8000-${String(i).padStart(12, "0")}`);
  said(await send(signedIn, "saveAlong", { people: many }), "tooManyAlong");
  expect(await state()).toEqual(before);
  expect(await row(`SELECT 1 FROM "trips" WHERE "programmeId" = $1::uuid`, [invitationId])).toHaveLength(0);

  // The same valid requests, signed in, do save: the refusals above are not a broken replay. Sent twice, they count once.
  for (const n of ["planBreak", "saveAlong"] as const) for (let i = 0; i < 2; i++) expect(await send(signedIn, n), n).toMatch(/"ok":true/);
  const after = await state();
  expect(after.trip).toMatchObject({ driverId, breakMinutes: 30 });
  expect(after.along).toEqual([{ personId: gunmanId }]);
  expect(after.audits).toBe(before.audits + 2);
  await visitor.dispose();
});
