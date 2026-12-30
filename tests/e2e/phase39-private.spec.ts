import { expect, test, type Page, type Request } from "@playwright/test";
import { actionIds, login, noConsoleErrors, query, signedInPage } from "./helpers";
import { work } from "./telegram";

// Private programmes (owner, 30 Dec 2026; DECISIONS 127): others see that the time is taken and nothing
// more, on every page, file, action and search; the MP or MLA, and whoever they choose, see it whole.

const tag = Math.random().toString(36).slice(2, 8);
const name = (x: string) => `E2E T39 ${x} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const DAY = "2072-05-17";
const SECRET = name("secret");
const PLACE = name("hideaway");
const PROMISE = name("promise");
let id = "";
let leg = "";
let file = "";
let labels: Record<string, unknown>[] = [];

const label = (who: "one" | "two", l: string) => row(`UPDATE "user" SET "alertLabel" = $2, "locale" = 'en' WHERE "username" = $1`, [login(who).username, l]);
/** Nothing of it, neither on the page nor in what the page was built from. */
const nothing = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  const all = (await page.content()) + (await (await page.request.get(path)).text());
  for (const x of [SECRET, PLACE, PROMISE, "Asha Contact"]) expect(all, `${path} tells ${x}`).not.toContain(x);
};

test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000 });

test.beforeAll(async () => {
  labels = await row(`SELECT "id", "alertLabel" FROM "user"`);
  await row(`UPDATE "user" SET "alertLabel" = 'none' WHERE "alertLabel" = 'executive'`);
  await label("one", "pa");
  await label("two", "none");
});
test.afterAll(async () => {
  await row(`DELETE FROM "todos" WHERE "text" LIKE 'E2E T39 %'`);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T39 %'`);
  await row(`UPDATE "user" SET "alertLabel" = 'none' WHERE "alertLabel" = 'executive'`);
  for (const u of labels) await row(`UPDATE "user" SET "alertLabel" = $2 WHERE "id" = $1`, [u.id, u.alertLabel]);
});

test("whoever makes it private sees it; another login sees only the time, and opens nothing", async ({ browser }) => {
  test.setTimeout(420_000);
  const one = await signedInPage(browser, "one");
  const clean = noConsoleErrors(one);
  await one.goto("/programmes/new");
  await one.locator("#title").fill(SECRET);
  await one.locator('input[name="kind"][value="private"]').check({ force: true });
  await one.locator("#date").fill(DAY);
  await one.locator("#start").fill("10:00");
  await one.locator("#place").fill(PLACE);
  await one.locator("#contactName").fill("Asha Contact");
  const letter = await one.screenshot({ clip: { x: 0, y: 0, width: 60, height: 60 } });
  await one.locator('input[type="file"]').first().setInputFiles({ name: "letter.png", mimeType: "image/png", buffer: letter });
  await one.locator("form.form button.btn-pri").click();
  await expect.poll(async () => (await row(`SELECT "id" FROM "programmes" WHERE "title" = $1`, [SECRET])).length).toBe(1);
  id = String((await row(`SELECT "id" FROM "programmes" WHERE "title" = $1`, [SECRET]))[0].id);
  expect((await row(`SELECT u."username" FROM "programme_viewers" v JOIN "user" u ON u."id" = v."userId" WHERE v."programmeId" = $1::uuid`, [id])).map((x) => x.username)).toEqual([login("one").username]);
  // The history says that something was added, not what.
  expect((await row(`SELECT "summary", "after" FROM "audit_logs" WHERE "entityId" = $1`, [id]))[0]).toEqual({ summary: "Private programme (programme.create)", after: null });

  await one.goto(`/programmes/${id}`);
  await expect(one.getByRole("heading", { name: SECRET })).toBeVisible();
  await expect(one.locator("button.who-sees")).toBeVisible();
  await one.goto(`/calendar/${DAY}`);
  await expect(one.getByRole("link", { name: new RegExp(SECRET) })).toBeVisible();
  clean();

  await row(`INSERT INTO "todos" ("id","text","programmeId","updatedAt") VALUES (gen_random_uuid(), $1, $2::uuid, now())`, [PROMISE, id]);
  file = String((await row(`SELECT "id" FROM "programme_files" WHERE "programmeId" = $1::uuid`, [id]))[0].id);
  expect((await one.request.get(`/api/files/${file}`)).status()).toBe(200);
  const trip = (await row(`INSERT INTO "trips" ("id","programmeId","updatedAt") VALUES (uuidv7(), $1::uuid, now()) ON CONFLICT ("programmeId") DO UPDATE SET "updatedAt" = now() RETURNING "id"`, [id]))[0].id;
  leg = String((await row(`INSERT INTO "trip_legs" ("id","tripId","position","mode","fromText","toText","departsAt","arrivesAt","updatedAt") VALUES (uuidv7(), $1::uuid, 1, 'train', $2, 'Kollam', '${DAY} 01:00', '${DAY} 03:00', now()) RETURNING "id"`, [trip, PLACE]))[0].id);

  const two = await signedInPage(browser, "two");
  for (const p of [`/calendar/${DAY}`, `/calendar?m=${DAY.slice(0, 7)}&d=${DAY}`, `/calendar?v=w&w=2072-05-16`, "/programmes?f=upcoming", "/todo", "/fund/work/new", "/programmes/link", "/", "/map"]) await nothing(two, p);
  // A search does not find it either.
  for (const q of [SECRET, PLACE, "Asha Contact"]) {
    await two.goto(`/programmes?f=all&q=${encodeURIComponent(q)}`);
    await expect(two.getByText("Nothing found")).toBeVisible();
    await expect(two.locator(".tl-item")).toHaveCount(0);
  }
  await two.goto(`/calendar/${DAY}`);
  const card = two.locator(".tl-item", { hasText: "Private programme" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("10:00");
  await expect(two.locator(`a[href*="${id}"]`)).toHaveCount(0);
  for (const p of [`/programmes/${id}`, `/programmes/${id}/edit`, `/programmes/${id}/history`, `/programmes/${id}/trip`, `/programmes/${id}/letter`, `/tickets/${leg}`]) {
    await nothing(two, p);
    await expect(two.locator("form.form, .prog-title, .history-list, .tk-end")).toHaveCount(0);
  }
  expect((await two.request.get(`/api/files/${file}`)).status()).toBe(404);
  expect(await (await two.request.get(`/api/files/${leg}`)).text()).toBe("Not found");
  expect((await two.request.get(`/api/vehicle-photo/${leg}`)).status()).toBe(404);
});

test("no action works on it for somebody who does not see it, whatever is posted", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const two = await signedInPage(browser, "two");
  const todo = String((await row(`SELECT "id" FROM "todos" WHERE "text" = $1`, [PROMISE]))[0].id);
  const state = async () => (await row(`SELECT to_jsonb(p) AS p, (SELECT jsonb_agg(to_jsonb(t) ORDER BY t."id") FROM "todos" t WHERE t."programmeId" = p."id") AS t, (SELECT jsonb_agg(to_jsonb(l)) FROM "trip_legs" l WHERE l."id" = $2::uuid) AS l, (SELECT count(*) FROM "programme_viewers" v WHERE v."programmeId" = p."id") AS v, (SELECT to_jsonb(x) FROM "trips" x WHERE x."programmeId" = p."id") AS x FROM "programmes" p WHERE p."id" = $1::uuid`, [id, leg]))[0];
  const before = await state();
  const version = String((before.p as { version: number }).version);
  // The pages that carry these actions have to be built once.
  const open = String((await row(`INSERT INTO "programmes" ("id","title","kind","status","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, 'official', 'planned', '2072-06-02 05:00', '2072-06-02 06:00', now()) RETURNING "id"`, [name("open")]))[0].id);
  for (const p of [`/programmes/${open}`, `/programmes/${open}/edit`, `/programmes/${open}/trip`, `/calendar/2072-06-02`, "/todo", "/programmes?f=invitations"]) await two.goto(p);
  // One real tap shows how the browser posts a form; the same is then sent with other fields.
  await two.goto(`/programmes/${open}?tab=promises`);
  const add = two.locator("form.todo-add");
  await add.locator("#todo-text").fill(name("tap"));
  const [tap] = await Promise.all([two.waitForRequest((r: Request) => r.method() === "POST" && !!r.headers()["next-action"]), add.getByRole("button").last().click()]);
  const body = tap.postDataBuffer()!.toString("latin1");
  const root = /name="0"\r\n\r\n([\s\S]*?)\r\n--/.exec(body)![1];
  const prefix = /name="([^"]*)programmeId"/.exec(body)![1];
  await expect.poll(async () => (await row(`SELECT 1 FROM "todos" WHERE "text" = $1`, [name("tap")])).length).toBe(1);
  const ids = actionIds(process.env.NEXT_DIST_DIR ?? ".next-e2e");
  const post = async (action: string, fields: Record<string, string>) => {
    const key = ids.get(action);
    expect(key, action).toBeTruthy();
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(prefix + k, v);
    f.append("0", root);
    const r = await two.context().request.post(`/programmes/${open}`, { headers: { "next-action": key!, origin: baseURL!, accept: "text/x-component" }, multipart: f, maxRedirects: 0 });
    return r.text();
  };
  const all: [string, Record<string, string>][] = [
    ["saveProgramme", { id, version, kind: "official", title: "taken over", date: DAY, start: "11:00" }],
    ["markProgramme", { id, version, mark: "missed" }],
    ["postponeProgramme", { id, version, day: "2072-05-18", start: "10:00" }],
    ["acceptInvitation", { id, version }],
    ["declineInvitation", { id, version, reply: "" }],
    ["addTodo", { programmeId: id, text: "x" }],
    ["setTodoDone", { id: todo, done: "1" }],
    ["closeTodo", { id: todo, how: "done", note: "" }],
    ["deleteTodo", { id: todo }],
    ["deleteProgramme", { id, version }],
    ["saveTrip", { programmeId: id, version: "0" }],
    ["saveAlong", { programmeId: id, was: "" }],
    ["markTrip", { programmeId: id, step: "left" }],
    ["saveCar", { programmeId: id, kind: "own" }],
    ["planBreak", { programmeId: id, version: "0", minutes: "15" }],
    ["saveWhoSees", { programmeId: id, was: "" }],
  ];
  const bad: string[] = [];
  for (const [action, fields] of all) {
    const text = await post(action, fields);
    if (!text.includes("notAllowed")) bad.push(`${action}: ${text.slice(-200)}`);
  }
  expect(bad).toEqual([]);
  expect(await state()).toEqual(before);
});

test("the MP or MLA always sees it and chooses who else; without a login of theirs, one of those who see it", async ({ browser }) => {
  test.setTimeout(420_000);
  const [one, two, ga] = [await signedInPage(browser, "one"), await signedInPage(browser, "two"), await signedInPage(browser, "ga")];
  // While there is no login of the member, whoever sees it may add somebody.
  await one.goto(`/programmes/${id}`);
  await one.locator("button.who-sees").click();
  await expect(one.getByRole("dialog").getByRole("checkbox").first()).toBeVisible();
  // By its value: "the ticked one" is another one as soon as it is unticked.
  const ticked = async (page: Page) => page.locator(`dialog[open] label:has(input[name="who"][value="${await page.locator('dialog[open] input[name="who"]:checked').first().getAttribute("value")}"])`);
  await (await ticked(one)).click();
  await one.getByRole("dialog").getByRole("button", { name: "OK", exact: true }).click();
  await expect(one.getByRole("dialog").getByText("Choose at least one person.")).toBeVisible();

  await label("two", "executive");
  // With one, only they choose.
  await one.reload();
  await expect(one.locator(".who-sees")).toBeVisible();
  await expect(one.locator("button.who-sees")).toHaveCount(0);

  await two.goto(`/programmes/${id}`);
  await expect(two.getByRole("heading", { name: SECRET })).toBeVisible();
  await nothing(ga, `/programmes/${id}`);
  await nothing(ga, "/settings/history");
  await two.locator("button.who-sees").click();
  const sheet = two.getByRole("dialog");
  const mine = sheet.locator('input[name="who"]:checked');
  await expect(mine).toHaveCount(1);
  await (await ticked(two)).click();
  await sheet.getByRole("button", { name: "OK", exact: true }).dblclick();
  await expect.poll(async () => (await row(`SELECT 1 FROM "programme_viewers" WHERE "programmeId" = $1::uuid`, [id])).length).toBe(0);
  // Taken off: closed at once.
  await nothing(one, `/programmes/${id}`);
  await nothing(one, `/calendar/${DAY}`);

  // No longer private: everybody sees it, and the list is gone.
  await two.goto(`/programmes/${id}/edit`);
  await two.locator('label.kind-chip:has(input[name="kind"][value="official"])').click();
  await two.locator("form.form button.btn-pri").click();
  await two.waitForURL(new RegExp(`/programmes/${id}$|/calendar`));
  await one.goto(`/programmes/${id}`);
  await expect(one.getByRole("heading", { name: SECRET })).toBeVisible();
});

test("no time and no distance tells how far away a private one was, and only who chooses may open it to everybody", async ({ browser }) => {
  test.setTimeout(420_000);
  await label("one", "pa");
  await label("two", "none");
  const D = "2073-03-08";
  const one = String((await row(`SELECT "id" FROM "user" WHERE "username" = $1`, [login("one").username]))[0].id);
  const spot = async (x: string, lat: number) => String((await row(`INSERT INTO "places" ("id","name","latitude","longitude","updatedById","updatedAt") VALUES (gen_random_uuid(), $1, $2, 76.3, $3, now()) RETURNING "id"`, [name(x), lat, one]))[0].id);
  const prog = async (x: string, kind: string, from: string, to: string, place: string) => String((await row(`INSERT INTO "programmes" ("id","title","kind","status","startsAt","endsAt","placeId","createdById","updatedAt") VALUES (gen_random_uuid(), $1, $2, 'planned', $3::timestamp, $4::timestamp, $5::uuid, $6, now()) RETURNING "id"`, [name(x), kind, `${D} ${from}`, `${D} ${to}`, place, one]))[0].id);
  const [far, near] = [await spot("far house", 9.9), await spot("town", 10.4)];
  const secret = await prog("quiet", "private", "04:30", "05:30", far);
  await row(`INSERT INTO "programme_viewers" ("id","programmeId","userId") VALUES (gen_random_uuid(), $1::uuid, $2)`, [secret, one]);
  const next = await prog("after", "official", "09:00", "10:00", near);
  const driver = String((await row(`INSERT INTO "people" ("id","name","role","updatedAt") VALUES (gen_random_uuid(), $1, 'driver', now()) RETURNING "id"`, [name("driver")]))[0].id);
  for (const p of [secret, next]) await row(`INSERT INTO "trips" ("id","programmeId","driverId","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2::uuid, now())`, [p, driver]);

  const two = await signedInPage(browser, "two");
  // When to leave is not said, neither on its own page nor on the day.
  for (const path of [`/programmes/${next}?tab=travel`, `/calendar/${D}`]) {
    await two.goto(path);
    await expect(two.getByText(name("after")).filter({ visible: true }).first()).toBeVisible();
    await expect.soft(two.getByText(/Leave at/).filter({ visible: true })).toHaveCount(0);
  }
  // The driver's page does not say that they are on it.
  await two.goto(`/settings/people/${driver}`);
  const coming = two.locator(".people-coming");
  await expect(coming).toContainText(name("after"));
  await expect.soft(coming).not.toContainText("Private programme");

  // Moved too close to it: that there is too little time, and nothing to count with.
  await two.goto(`/programmes/${next}/edit`);
  await two.locator("#start").fill("11:20");
  await two.locator("form.form button.btn-pri").click();
  const pop = two.getByRole("alertdialog");
  await expect.soft(pop).toContainText("There is too little time between them.");
  expect.soft(await pop.innerText()).not.toMatch(/\d+ (min|hour|km)|leave/i);
  await pop.getByRole("button", { name: "Save anyway" }).click();
  await expect.poll(async () => (await row(`SELECT to_char("startsAt", 'HH24:MI') AS t FROM "programmes" WHERE "id" = $1::uuid`, [next]))[0].t).toBe("05:50");
  await two.goto(`/programmes/${next}?tab=travel`);
  await expect(two.getByText(/Cannot reach in time after/).filter({ visible: true })).toBeVisible();
  await expect.soft(two.getByText(/May start about|is also driving/).filter({ visible: true })).toHaveCount(0);

  // With a login of the MP or MLA, somebody they chose sees it but may not open it to everybody.
  await label("two", "executive");
  const o = await signedInPage(browser, "one");
  await o.goto(`/programmes/${secret}/edit`);
  await expect(o.locator('input[name="kind"]')).toHaveCount(1);
  // The page offers nothing else; posted all the same, the server refuses.
  await o.route(`**/programmes/${secret}/edit`, async (r) => {
    const body = r.request().postDataBuffer()?.toString("latin1");
    await r.continue(body ? { postData: Buffer.from(body.replace(/(kind"\r\n\r\n)private/, "$1official"), "latin1") } : {});
  });
  await o.locator("form.form button.btn-pri").click();
  await expect(o.getByText(/You may not do this/).filter({ visible: true }).first()).toBeVisible();
  expect((await row(`SELECT "kind" FROM "programmes" WHERE "id" = $1::uuid`, [secret]))[0].kind).toBe("private");
  await row(`DELETE FROM "programmes" WHERE "id" = ANY($1::uuid[])`, [[secret, next]]);
  await row(`UPDATE "people" SET "active" = false, "deletedAt" = now() WHERE "id" = $1::uuid`, [driver]);
});

test("a private programme never takes over the place of another private one its maker does not see", async ({ browser }) => {
  await label("one", "pa");
  await label("two", "none");
  const user = async (w: "one" | "two") => String((await row(`SELECT "id" FROM "user" WHERE "username" = $1`, [login(w).username]))[0].id);
  const one = await user("one");
  const place = String((await row(`INSERT INTO "places" ("id","name","latitude","longitude","address","updatedById","updatedAt") VALUES (gen_random_uuid(), $1, 9.91, 76.31, 'Secret lane 7', $2, now()) RETURNING "id"`, [name("villa"), one]))[0].id);
  const theirs = String((await row(`INSERT INTO "programmes" ("id","title","kind","status","startsAt","endsAt","placeId","createdById","updatedAt") VALUES (gen_random_uuid(), $1, 'private', 'planned', '2073-04-01 05:00', '2073-04-01 06:00', $2::uuid, $3, now()) RETURNING "id"`, [name("theirs"), place, one]))[0].id);
  await row(`INSERT INTO "programme_viewers" ("id","programmeId","userId") VALUES (gen_random_uuid(), $1::uuid, $2)`, [theirs, one]);
  const add = async (who: "one" | "two", title: string, day: string) => {
    const page = await signedInPage(browser, who);
    await page.goto("/programmes/new");
    await page.locator("#title").fill(title);
    await page.locator('label.kind-chip:has(input[name="kind"][value="private"])').click();
    await page.locator("#date").fill(day);
    await page.locator("#start").fill("10:00");
    await page.locator("#place").fill(name("villa"));
    await page.locator("form.form button.btn-pri").click();
    await expect.poll(async () => (await row(`SELECT 1 FROM "programmes" WHERE "title" = $1`, [title])).length).toBe(1);
    return String((await row(`SELECT "placeId" FROM "programmes" WHERE "title" = $1`, [title]))[0].placeId);
  };
  expect(await add("two", name("guess"), "2073-04-10")).not.toBe(place);
  expect(await add("one", name("again"), "2073-04-12")).toBe(place);
});

test("neither a day that runs late nor a break on the way says how long the road to or from it is", async ({ browser }) => {
  test.setTimeout(300_000);
  await label("one", "pa");
  await label("two", "none");
  const D = "2073-05-10";
  const spot = async (x: string, lat: number) => String((await row(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, $2, 76.3, now()) RETURNING "id"`, [name(x), lat]))[0].id);
  const prog = async (x: string, kind: string, from: string, to: string, place: string, over: string | null = null) => String((await row(`INSERT INTO "programmes" ("id","title","kind","status","startsAt","endsAt","placeId","overAt","updatedAt") VALUES (gen_random_uuid(), $1, $2, 'planned', $3::timestamp, $4::timestamp, $5::uuid, $6::timestamp, now()) RETURNING "id"`, [name(x), kind, `${D} ${from}`, `${D} ${to}`, place, over && `${D} ${over}`]))[0].id);
  const [town, house] = [await spot("known town", 10.4), await spot("other house", 9.9)];
  // 9:00 to 10:00, left at 10:20; a private one 55 km away at 10:30; the next one at 12:45.
  await prog("known", "official", "03:30", "04:30", town, "04:50");
  const secret = await prog("hidden", "private", "05:00", "06:00", house);
  const next = await prog("third", "official", "07:15", "08:15", town);
  await row(`INSERT INTO "trips" ("id","programmeId","ownMinutes","updatedAt") VALUES (gen_random_uuid(), $1::uuid, 90, now())`, [next]);
  work([{ do: "refresh", at: `${D}T04:50:30Z` }]);
  expect.soft(await row(`SELECT "kind", "facts" FROM "alerts" WHERE "kind" = 'runningLate' AND "programmeId" = ANY($1::uuid[])`, [[secret, next]])).toEqual([]);
  const two = await signedInPage(browser, "two");
  await two.goto(`/programmes/${next}?tab=travel`);
  await expect(two.locator(".trip:visible")).toBeVisible();
  await expect.soft(two.locator(".trip:visible")).not.toContainText("May start about");
  // Without figures of the office's own the road is not handed on at all.
  await row(`UPDATE "trips" SET "ownMinutes" = NULL WHERE "programmeId" = $1::uuid`, [next]);
  expect(work([{ do: "road", id: next }])[0]).toMatchObject({ road: 0, free: null, secret: true });
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND "sendFrom" > now() + interval '30 days'`);
});
