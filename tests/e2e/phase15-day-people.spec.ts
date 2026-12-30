import { expect, test, type Locator, type Page } from "@playwright/test";
import { drivesTo, login, noConsoleErrors, query, signedInPage } from "./helpers";
import { work } from "./telegram";

// The owner's wishes of 25 Dec 2026 (DECISIONS 34-37): the crew goes on through the day, the day's
// first trip asks where it starts, one list of people with a tick for a login, temporary logins, and
// deleting that keeps the names.

const tag = Math.random().toString(36).slice(2, 8);
const ist = (n: number) => new Date(Date.now() + 330 * 60_000 + n * 86_400_000).toISOString().slice(0, 10);
const one = async <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => (await query<T>(sql, p))[0];

const programme = async (title: string, day: string, hour: number) =>
  String((await one(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","updatedAt") VALUES (uuidv7(), $1, $2::timestamptz AT TIME ZONE 'UTC', ($2::timestamptz + interval '1 hour') AT TIME ZONE 'UTC', now()) RETURNING "id"`, [title, `${day}T${String(hour).padStart(2, "0")}:00:00+05:30`]))!.id);
const person = async (name: string, role = "staff") => String((await one(`INSERT INTO "people" ("id","name","role","updatedAt") VALUES (uuidv7(), $1, $2, now()) RETURNING "id"`, [name, role]))!.id);
const crew = async (programmeId: string) =>
  one<{ driver: string | null; car: string | null; people: string[] }>(
    `SELECT d."name" AS "driver", v."name" AS "car", coalesce((SELECT array_agg(p."name" ORDER BY p."name") FROM "trip_people" x JOIN "people" p ON p."id" = x."personId" WHERE x."tripId" = t."id"), '{}') AS "people" FROM "trips" t LEFT JOIN "people" d ON d."id" = t."driverId" LEFT JOIN "vehicles" v ON v."id" = t."vehicleId" WHERE t."programmeId" = $1::uuid`,
    [programmeId],
  );
// Left there, they would clash with the days other tests use.
test.afterAll(() => query(`DELETE FROM "programmes" WHERE "title" LIKE 'Plain trip %'`));
const freeDay = async () => {
  for (let i = 0; i < 80; i++) {
    const n = 60 + Math.floor(Math.random() * 300);
    if (!(await query(`SELECT 1 FROM "programmes" WHERE "startsAt" >= $1::timestamptz AT TIME ZONE 'UTC' AND "startsAt" < $2::timestamptz AT TIME ZONE 'UTC' LIMIT 1`, [`${ist(n - 1)}T00:00:00+05:30`, `${ist(n + 2)}T00:00:00+05:30`])).length) return n;
  }
  throw new Error("no free day");
};
const sheetOf = async (page: Page, id: string) => {
  await page.goto(`/programmes/${id}?tab=travel`);
  await page.getByRole("button", { name: "Change the distance or where they start" }).click();
  const sheet = page.getByRole("dialog", { name: "The way there" });
  await expect(sheet).toBeVisible();
  return sheet;
};
/** The two small pictures on the programme's page (update 9): its car, and who goes along. */
const pick = async (page: Page, id: string, what: "car" | "people", choose: (sheet: Locator) => Promise<void>) => {
  await page.goto(`/programmes/${id}`);
  await page.locator(".car-chips").filter({ visible: true }).getByRole("button", { name: what === "car" ? /^Change the car/ : /^Change who goes along/ }).click();
  const sheet = page.getByRole("dialog", { name: what === "car" ? "Car" : "Going along" });
  await choose(sheet);
  await sheet.getByRole("button", { name: what === "car" ? "Save" : "OK" }).dblclick();
  await expect(sheet).toBeHidden();
};

test("driver, vehicle and people go on until the evening; the first trip asks where the day starts", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const n = await freeDay();
  const day = ist(n);
  // No usual car while this runs: only what is chosen here.
  await query(`UPDATE "vehicles" SET "usual" = false WHERE "usual"`);
  await query(`INSERT INTO "vehicles" ("id","name","updatedAt") VALUES (uuidv7(), $1, now())`, [`Another ${tag}`]);
  const [d1, d2, along, joins, car] = [`Drv1 ${tag}`, `Drv2 ${tag}`, `Along ${tag}`, `Joins ${tag}`, `Car ${tag}`];
  await person(d1, "driver");
  await person(d2, "driver");
  await person(along);
  await person(joins);
  await query(`INSERT INTO "vehicles" ("id","name","updatedAt") VALUES (uuidv7(), $1, now())`, [car]);
  // A private one that afternoon: its people are always chosen by hand, they would get its messages.
  const secret = await programme(`Crew private ${tag}`, day, 13);
  await query(`UPDATE "programmes" SET "kind" = 'private' WHERE "id" = $1::uuid`, [secret]);
  const [a, b, c] = [await programme(`Crew A ${tag}`, day, 9), await programme(`Crew B ${tag}`, day, 12), await programme(`Crew C ${tag}`, day, 15)];
  const next = await programme(`Crew next ${tag}`, ist(n + 1), 9);

  // The question, with last night's place as the answer; another place needs a name.
  let sheet = await sheetOf(page, a);
  const ask = sheet.getByRole("group", { name: "Where does the day start?" });
  await expect(ask.getByRole("radio", { name: /Last night's place/ })).toBeChecked();
  await ask.getByRole("radio", { name: "Another place" }).check();
  await sheet.getByRole("button", { name: "OK" }).click();
  await expect(sheet.locator(".form-answer.is-error")).toHaveText("Fill in the place.");
  await sheet.getByLabel("Leaving from").fill(`Rest house ${tag} @ 8.8932, 76.6141`);
  await sheet.getByRole("button", { name: "OK" }).dblclick();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(`From Rest house ${tag}`).filter({ visible: true }).first()).toBeVisible();
  await pick(page, a, "car", async (s) => {
    await s.getByRole("radio", { name: car }).check();
    await s.getByRole("radio", { name: d1 }).check();
  });
  await pick(page, a, "people", (s) => s.getByRole("checkbox", { name: along }).check());
  for (const x of [a, b, c]) expect(await crew(x), x).toEqual({ driver: d1, car, people: [along] });
  expect(await crew(secret)).toBeUndefined();
  // Never past the day.
  expect((await crew(next)) ?? { driver: null, car: null, people: [] }).toEqual({ driver: null, car: null, people: [] });
  expect(await query(`SELECT 1 FROM "audit_logs" WHERE "action" = 'trip.carry' AND "entityId" = ANY($1)`, [[b, c]])).toHaveLength(2);

  // Back to last night's place.
  sheet = await sheetOf(page, a);
  await expect(sheet.getByRole("radio", { name: "Another place" })).toBeChecked();
  await sheet.getByRole("radio", { name: /Last night's place/ }).check();
  await sheet.getByRole("button", { name: "OK" }).click();
  await expect(sheet).toBeHidden();
  expect((await one(`SELECT "fromPlaceId" FROM "trips" WHERE "programmeId" = $1::uuid`, [a]))!.fromPlaceId).toBeNull();

  // Somebody joins half-way: from there on, not before. A later one does not ask where the day starts.
  sheet = await sheetOf(page, b);
  await expect(sheet.getByText("Where does the day start?")).toHaveCount(0);
  await pick(page, b, "people", (s) => s.getByRole("checkbox", { name: joins }).check());
  expect((await crew(a))!.people).toEqual([along]);
  expect((await crew(c))!.people).toEqual([along, joins]);

  // Only for this one.
  await pick(page, b, "car", async (s) => {
    await s.getByRole("radio", { name: d2 }).check();
    await s.getByRole("radio", { name: "Only this programme" }).check();
  });
  expect((await crew(b))!.driver).toBe(d2);
  expect((await crew(c))!.driver).toBe(d1);

  // One that is added later takes over from the one before it; one that has left is not changed.
  await page.goto("/programmes/new");
  await page.getByLabel("Name of the programme").fill(`Crew D ${tag}`);
  await page.getByLabel("Date").fill(day);
  await page.locator("#start").fill("18:00");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.waitForURL(/\/programmes\/[0-9a-f-]{36}$/);
  const d = page.url().split("/").pop()!;
  expect(await crew(d)).toEqual({ driver: d1, car, people: [along, joins] });
  await query(`UPDATE "trips" SET "departedAt" = now() WHERE "programmeId" = $1::uuid`, [d]);
  await pick(page, c, "car", (s) => s.getByRole("radio", { name: d2 }).check());
  expect((await crew(c))!.driver).toBe(d2);
  expect((await crew(d))!.driver).toBe(d1);
  clean();
});

test("one form: staff, a guest until a day, a temporary login; it ends by itself and can be deleted", async ({ browser }) => {
  test.setTimeout(300_000);
  const ga = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(ga);
  const name = `Guest ${tag}`;
  const username = `e2e_g${tag}@example.com`;
  const password = `pw-${tag}-Zq7!xx`;

  await ga.goto("/settings");
  await ga.getByRole("link", { name: /People and vehicles/ }).filter({ visible: true }).click();
  await ga.getByRole("link", { name: "Add a person" }).filter({ visible: true }).click();
  await ga.getByLabel("Name", { exact: true }).fill(name);
  await ga.getByLabel("Whose staff").selectOption({ value: "1" });
  await ga.getByLabel("Designation").fill("Private Secretary");
  await ga.getByLabel("Drives a vehicle").check();
  await ga.getByLabel(/^Only for a few days/).check();
  await ga.getByLabel("Until which day").fill(ist(-1));
  await ga.getByLabel("Needs a login").check();
  await ga.getByLabel("Mail ID", { exact: true }).fill(username);
  await ga.getByLabel("Password", { exact: true }).fill(password);
  await ga.getByRole("button", { name: "Add a person" }).click();
  await expect(ga.locator(".form-answer[role=alert]")).toHaveText("Choose a day from today, at most two years ahead.");
  await ga.getByLabel("Until which day").fill(ist(3));
  await ga.getByRole("button", { name: "Add a person" }).dblclick();
  await ga.waitForURL(/\/settings\/people$/);
  const row = ga.getByRole("link", { name: new RegExp(name) });
  await expect(row).toContainText(/Private Secretary · Driver · (MP|MLA)'s staff · Guest until/);
  await expect(row).toContainText("Login");
  const p = (await one<{ id: string; userId: string }>(`SELECT "id", "userId" FROM "people" WHERE "name" = $1`, [name]))!;
  expect((await one(`SELECT "untilDay"::text AS d, "role" FROM "user" WHERE "id" = $1`, [p.userId]))!).toEqual({ d: ist(3), role: "office" });

  // An office login sees the person, but no way to end or change the login; nor by sending it.
  const office = await signedInPage(browser, "one");
  await office.goto(`/settings/people/${p.id}`);
  await expect(office.getByText("the name cannot be changed here")).toBeVisible();
  for (const b of ["Switch off", "Delete", "Set new password"]) await expect(office.getByRole("button", { name: b })).toHaveCount(0);
  await office.getByLabel("Name", { exact: true }).fill(`Taken over ${tag}`);
  await office.getByRole("button", { name: "Save", exact: true }).click();
  await expect(office.locator(".form-answer[role=alert]")).toHaveText("This person has a login: this cannot be changed here.");
  // No direction characters in a name, and at least one letter.
  await office.goto("/settings/people/new?kind=person");
  await office.getByLabel("Name", { exact: true }).fill("\u202e 123 \u202c");
  await office.getByRole("button", { name: "Add a person" }).click();
  await expect(office.locator(".form-answer[role=alert]:visible")).toHaveText("Fill in the name.");
  // Deleting: their own request for a person without a login, with this one's id put in.
  const plain = await person(`Plain ${tag}`, "driver");
  const trip = await programme(`Plain trip ${tag}`, ist(await freeDay()), 10);
  await drivesTo(trip, plain);
  await office.goto(`/settings/people/${plain}`);
  await office.route(`**/settings/people/${plain}`, async (route) => {
    const body = route.request().postDataBuffer()?.toString("latin1");
    if (!body) return route.continue();
    return route.continue({ postData: Buffer.from(body.replaceAll(plain, p.id), "latin1") });
  });
  await office.getByRole("button", { name: "Delete" }).click();
  await office.getByRole("button", { name: "Yes, delete" }).click();
  await expect(office.locator("dialog[open] .form-answer[role=alert]")).toHaveText("This person has a login: this cannot be changed here.");
  await office.unroute(`**/settings/people/${plain}`);
  expect(await one(`SELECT "deletedAt" FROM "people" WHERE "id" = $1::uuid`, [p.id])).toEqual({ deletedAt: null });

  // Without a login: anybody in the office. Off the trip still to come; the name may be used again.
  await office.getByRole("button", { name: "Yes, delete" }).click();
  await office.waitForURL(/\/settings\/people$/);
  await expect(office.getByRole("link", { name: new RegExp(`Plain ${tag}`) })).toHaveCount(0);
  expect(await one(`SELECT "active", "phoneSealed", "name" FROM "people" WHERE "id" = $1::uuid`, [plain])).toEqual({ active: false, phoneSealed: null, name: `Plain ${tag}` });
  expect((await one(`SELECT "driverId" FROM "trips" WHERE "programmeId" = $1::uuid`, [trip]))!.driverId).toBeNull();
  await person(`Plain ${tag}`);

  // The temporary login: a session of it ends with its last day at once, and the worker switches it off.
  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/login");
  await guest.getByLabel("Mail ID or user name").fill(username);
  await guest.getByLabel("Password").fill(password);
  await guest.getByRole("button", { name: "Sign in" }).click();
  // A new login is asked for its own password first; wait until that page stands.
  await guest.waitForURL(/\/welcome/);
  await guest.waitForLoadState("networkidle");
  await query(`UPDATE "user" SET "untilDay" = $2::date WHERE "id" = $1`, [p.userId, ist(-1)]);
  await query(`UPDATE "people" SET "untilDay" = $2::date WHERE "id" = $1::uuid`, [p.id, ist(-1)]);
  await guest.goto("/settings");
  await expect(guest).toHaveURL(/\/login/);
  work([{ do: "jobs" }]);
  expect(await one(`SELECT u."active" AS u, p."active" AS p FROM "user" u JOIN "people" p ON p."userId" = u."id" WHERE u."id" = $1`, [p.userId])).toEqual({ u: false, p: false });
  expect(await query(`SELECT 1 FROM "session" WHERE "userId" = $1`, [p.userId])).toHaveLength(0);

  // The Global Admin deletes the person with the login: nothing to sign in with is left.
  await ga.goto(`/settings/people/${p.id}`);
  await ga.getByRole("button", { name: "Delete this person" }).click();
  await ga.getByRole("button", { name: "Yes, delete" }).filter({ visible: true }).dblclick();
  await ga.waitForURL(/\/settings\/people$/);
  expect(await one(`SELECT "username", "active", "name", (SELECT count(*)::int FROM "account" a WHERE a."userId" = u."id") AS n FROM "user" u WHERE "id" = $1`, [p.userId])).toEqual({ username: null, active: false, name, n: 0 });
  await ga.goto(`/settings/people/${p.id}`);
  await expect(ga.getByLabel("Name", { exact: true })).toHaveCount(0);
  expect(await (await ga.request.get(`/settings/people/${p.id}`)).text()).not.toContain(name);
  await guest.goto("/login");
  await guest.getByLabel("Mail ID or user name").fill(username);
  await guest.getByLabel("Password").fill(password);
  await guest.getByRole("button", { name: "Sign in" }).click();
  await expect(guest.locator(".form-answer[role=alert]")).toHaveText("Wrong mail ID or password.");
  clean();
});

test("a login for somebody in the list, its last day, and deleting only the login", async ({ browser }) => {
  test.setTimeout(240_000);
  const ga = await signedInPage(browser, "ga");
  const id = await person(`Later ${tag}`);
  await query(`UPDATE "people" SET "standIn" = true, "untilDay" = $2::date WHERE "id" = $1::uuid`, [id, ist(9)]);
  await ga.goto(`/settings/people/${id}`);
  await ga.locator("summary", { hasText: "Add a login" }).click();
  const username1 = `E2E_taken${tag}@Example.com`;
  await query(`INSERT INTO "user" ("id","name","email","username","displayUsername","role","active","updatedAt") VALUES (gen_random_uuid()::text, 'E2E taken', $1, $1, $1, 'office', false, now())`, [username1.toLowerCase()]);
  await ga.getByLabel("Mail ID", { exact: true }).fill(username1);
  await ga.getByLabel("Password", { exact: true }).fill(`pw-${tag}-Later!7`);
  await ga.getByRole("button", { name: "Add login" }).click();
  await expect(ga.locator(".form-answer[role=alert]")).toHaveText("This mail ID is already used.");
  await ga.getByLabel("Mail ID", { exact: true }).fill(`e2e_l${tag}@example.com`);
  await ga.getByRole("button", { name: "Add login" }).dblclick();
  await expect(ga.getByRole("heading", { name: "Alerts as" })).toBeVisible();
  const u = String((await one(`SELECT "userId" FROM "people" WHERE "id" = $1::uuid`, [id]))!.userId);
  // Somebody who stands in until a day: their login ends with them.
  const lastDay = async () => (await one(`SELECT "untilDay"::text AS d FROM "user" WHERE "id" = $1`, [u]))!.d;
  expect(await lastDay()).toBe(ist(9));
  // One last day for both (owner, 30 Dec 2026): it is asked once, and the login goes along.
  await expect(ga.locator("summary", { hasText: "Temporary login" })).toHaveCount(0);
  await ga.getByLabel("Until which day").fill(ist(5));
  await ga.locator("form:visible").filter({ has: ga.getByLabel("Until which day") }).getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await one(`SELECT "untilDay"::text AS d FROM "user" WHERE "id" = $1`, [u]))!.d).toBe(ist(5));
  await ga.getByRole("button", { name: "Delete the login" }).click();
  await ga.getByRole("button", { name: "Yes, delete" }).filter({ visible: true }).click();
  await expect(ga.locator("summary", { hasText: "Add a login" })).toBeVisible();
  expect(await one(`SELECT "userId", "active", "deletedAt" FROM "people" WHERE "id" = $1::uuid`, [id])).toEqual({ userId: null, active: true, deletedAt: null });
  // The Global Admin's own login cannot be deleted, whatever is sent: there is no page for it.
  const own = await one(`SELECT "id" FROM "user" WHERE "username" = $1`, [login("ga").username]);
  await ga.goto(`/settings/logins/${own!.id}`);
  await expect(ga.getByRole("button", { name: "Delete" })).toHaveCount(0);
});
