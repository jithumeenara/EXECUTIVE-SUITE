import { expect, request as pwRequest, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { actionIds, laterTwice, login, noConsoleErrors, query, signedInPage } from "./helpers";

// The owner's wishes of 30 Dec 2026 (docs/rebuild/UPDATE12.md): the first sign-in, mail ID and phone checks, devices,
// what one's own login still lacks; the vehicle's offices and photo, a photo sent in through the ride link, the link
// icon on "Add programme", and marks on a flight only when they can be true. E2e database only.

const tag = Math.random().toString(36).slice(2, 8);
const row = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => query<T>(sql, p);
const one = async <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => (await row<T>(sql, p))[0];
const idOf = async (sql: string, p: unknown[] = []) => (await one<{ id: string }>(sql, p)).id;
const png = (r: number) => sharp({ create: { width: 120, height: 90, channels: 3, background: { r, g: 90, b: 60 } } }).png().toBuffer();
const NOW = `(now() AT TIME ZONE 'UTC')`;
const mail = `e2e_t38${tag}@example.com`;
const person = `E2E T38 person ${tag}`;

test.use({ actionTimeout: 20_000 });
test.afterAll(async () => {
  await row(`DELETE FROM "trip_legs" WHERE "toText" LIKE $1`, [`%T38 ${tag}`]);
  await row(`DELETE FROM "vehicles" WHERE "name" LIKE 'E2E T38 %'`);
  await row(`DELETE FROM "member_bases" WHERE "label" LIKE 'E2E T38 %'`);
  await row(`UPDATE "user" SET "active" = false, "alertLabel" = 'none' WHERE "username" LIKE 'e2e\\_t38%'`);
  await row(`UPDATE "people" SET "active" = false WHERE "name" LIKE 'E2E T38 %'`);
});

async function signIn(browser: Browser, username: string, password: string): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 360, height: 800 } })).newPage();
  await row(`UPDATE "rateLimit" SET "count" = 0 WHERE "key" LIKE '%/sign-in/username'`);
  await page.goto("/login");
  await page.getByLabel("Mail ID or user name").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  return page;
}

test("a new login: checked mail ID and phone, the first sign-in asks, and the Global Admin sees the devices", async ({ browser }) => {
  test.setTimeout(420_000);
  const given = `pw-${tag}-Zq7!xx`;
  const own = `my-${tag}-Own9!yy`;
  const ga = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(ga);
  await ga.goto("/settings/people/new?kind=person");
  await ga.getByLabel("Name", { exact: true }).fill(person);
  await ga.getByLabel("Phone").fill("98765");
  await ga.getByLabel("Needs a login").check();
  await ga.getByLabel("Mail ID", { exact: true }).fill(`e2e_t38${tag}@gmial.com`);
  await ga.getByLabel("Password", { exact: true }).fill(given);
  // Said while it is typed, and the server refuses it as well.
  await expect(ga.getByText("Check the phone number", { exact: false }).filter({ visible: true }).first()).toBeVisible();
  await expect(ga.getByText("it looks wrongly typed", { exact: false }).filter({ visible: true }).first()).toBeVisible();
  await ga.getByRole("button", { name: "Add a person" }).click();
  await expect(ga.locator(".form-answer[role=alert]:visible")).toBeVisible();
  expect(await row(`SELECT 1 FROM "people" WHERE "name" = $1`, [person])).toHaveLength(0);
  await ga.getByLabel("Phone").fill("9876500038");
  await ga.getByLabel("Mail ID", { exact: true }).fill(`  ${mail.toUpperCase()} `);
  await ga.getByRole("button", { name: "Add a person" }).dblclick();
  await ga.waitForURL(/\/settings\/people$/);
  const p = await one<{ id: string; uid: string; username: string; given: boolean; asks: boolean }>(`SELECT p."id", u."id" AS uid, u."username", u."passwordGiven" AS given, u."asksFirst" AS asks FROM "people" p JOIN "user" u ON u."id" = p."userId" WHERE p."name" = $1`, [person]);
  expect(p).toMatchObject({ username: mail, given: true, asks: true });

  // The first sign-in: the password, then two-step. Both explained, both may wait.
  const me = await signIn(browser, mail, given);
  const cleanMe = noConsoleErrors(me);
  await me.waitForURL(/\/welcome/);
  await expect(me.getByRole("heading", { name: "Change your password now?" })).toBeVisible();
  expect(await me.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // The given one typed again is not a new one.
  await me.getByLabel("Current password").fill(given);
  await me.getByLabel("New password", { exact: true }).fill(given);
  await me.getByLabel("New password again").fill(given);
  await me.getByRole("button", { name: "Change password" }).click();
  await expect(me.getByText("This is the present password. Choose a new one.")).toBeVisible();
  expect((await one<{ g: boolean }>(`SELECT "passwordGiven" AS g FROM "user" WHERE "id" = $1`, [p.uid])).g).toBe(true);
  await me.getByLabel("Current password").fill(given);
  await me.getByLabel("New password", { exact: true }).fill(own);
  await me.getByLabel("New password again").fill(own);
  await me.getByRole("button", { name: "Change password" }).dblclick();
  await expect(me.getByRole("heading", { name: "Make your account safer?" })).toBeVisible({ timeout: 30_000 });
  await me.locator(".welcome:visible").getByText("Later", { exact: true }).click();
  await me.waitForURL((u) => u.pathname === "/");
  // The dashboard says what is still open, and not what is done.
  const safety = me.locator(".safety:visible");
  await expect(safety.getByText("Two-step sign-in (MFA) is not on")).toBeVisible();
  await expect(safety.getByText("You still use the password you were given")).toHaveCount(0);
  await safety.getByText("Two-step sign-in (MFA) is not on").click();
  await me.waitForURL(/\/settings\/security\/two-step$/);
  await expect(me.getByText("Somebody who learns your password still cannot get in.").filter({ visible: true }).first()).toBeVisible();

  // Devices: a count in the list, one row on the page, signed out from there.
  await ga.goto("/settings/people");
  await expect(ga.getByRole("link", { name: new RegExp(person) })).toContainText("1 device");
  await ga.goto(`/settings/people/${p.id}`);
  const devices = ga.getByTestId("login-devices").filter({ visible: true });
  await expect(devices.getByRole("listitem")).toHaveCount(1);
  await devices.getByRole("button", { name: /^Sign out/ }).click();
  await ga.getByRole("button", { name: "OK", exact: true }).filter({ visible: true }).click();
  await expect(ga.getByText("Not signed in anywhere now.")).toBeVisible();
  await me.goto("/settings");
  await expect(me).toHaveURL(/\/login/);
  cleanMe();
  await me.context().close();

  // A new password from the Global Admin asks again; "Later" for the password keeps the line on the dashboard.
  await ga.locator("summary", { hasText: "New password" }).click();
  await ga.getByLabel("New password").fill(given);
  await ga.getByRole("button", { name: "Set new password" }).click();
  await expect.poll(async () => (await one<{ g: boolean }>(`SELECT "passwordGiven" AS g FROM "user" WHERE "id" = $1`, [p.uid])).g).toBe(true);
  const back = await signIn(browser, mail, given);
  await back.waitForURL(/\/welcome/);
  await laterTwice(back);
  await expect(back.locator(".safety:visible").getByText("You still use the password you were given")).toBeVisible();
  await back.goto("/welcome");
  await back.waitForURL((u) => u.pathname === "/");

  // The same login on a second device: said at once after signing in, in a popup, and signed out from there.
  await expect(back.getByRole("alertdialog")).toHaveCount(0);
  const third = await signIn(browser, mail, given);
  const warn = third.getByRole("alertdialog", { name: "Your login is open on 1 other device" });
  await expect(warn).toBeVisible();
  expect(await third.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await warn.getByRole("button", { name: "They are all mine" }).click();
  await expect(warn).toBeHidden();
  await third.reload();
  await expect(third.locator(".safety:visible")).toBeVisible();
  await expect(third.getByRole("alertdialog")).toHaveCount(0);
  await third.context().close();
  const fourth = await signIn(browser, mail, given);
  const two = fourth.getByRole("alertdialog", { name: "Your login is open on 2 other devices" });
  await two.getByRole("button", { name: /^Sign out: / }).first().click();
  const sessions = async () => (await one<{ n: number }>(`SELECT count(*)::int AS n FROM "session" WHERE "userId" = $1`, [p.uid])).n;
  await expect.poll(sessions).toBe(2);
  await fourth.getByRole("button", { name: "Sign out all the others" }).dblclick();
  await expect.poll(sessions).toBe(1);
  await expect(fourth.getByRole("alertdialog")).toBeHidden();
  await back.goto("/settings");
  await expect(back).toHaveURL(/\/login/);

  // An office login sees neither devices nor the parts of the Global Admin, and cannot reach them by hand.
  const office = await signedInPage(browser, "two");
  await office.goto("/settings/people");
  await expect(office.getByRole("link", { name: new RegExp(person) })).toBeVisible();
  await expect(office.getByText(/\d+ devices?$/)).toHaveCount(0);
  await office.goto(`/settings/people/${p.id}`);
  await expect(office.getByTestId("login-devices")).toHaveCount(0);
  const ids = actionIds(process.env.NEXT_DIST_DIR ?? ".next-e2e");
  for (const name of ["endDeviceOf", "endTwoStepFor", "mailLogin", "newPassword"]) {
    const action = ids.get(name);
    if (!action) throw new Error(`${name} is not in the list of actions`);
    const answer = await office.evaluate(
      async ([a, uid]) => {
        const f = new FormData();
        for (const [k, v] of Object.entries({ "1_id": uid, "1_username": "e2e_t38x@example.com", "1_password": "Taken-over-9!z", "1_was": "" })) f.append(k, v);
        f.append("0", '[null,"$K1"]');
        const r = await fetch("/settings/logins", { method: "POST", headers: { "next-action": a, accept: "text/x-component" }, body: f });
        return r.text();
      },
      [action, p.uid] as const,
    );
    expect(answer, name).not.toMatch(/"ok":true/);
  }
  expect(await one(`SELECT "username" AS u, (SELECT count(*)::int FROM "session" s WHERE s."userId" = u."id") AS n FROM "user" u WHERE "id" = $1`, [p.uid])).toEqual({ u: mail, n: 1 });
  await back.context().close();
  await fourth.context().close();
  // Mail IDs are masked in the history, phones are not there at all.
  const lines = JSON.stringify(await row(`SELECT a::text AS l FROM "audit_logs" a WHERE a."entityId" IN ($1, $2)`, [p.id, p.uid]));
  expect(lines).not.toContain(mail);
  expect(lines).not.toContain("9876500038");
  clean();
});

test("the login of the MP or MLA is added by whom the Global Admin lets, and only added", async ({ browser }) => {
  test.setTimeout(240_000);
  const two = login("two").username;
  const lets = (on: boolean) => row(`UPDATE "user" SET "addsMember" = $2 WHERE "username" = $1`, [two, on]);
  // Whoever is the member's login now steps aside for this test, and comes back.
  const was = await row<{ id: string }>(`UPDATE "user" SET "alertLabel" = 'none' WHERE "alertLabel" = 'executive' RETURNING "id"`);
  const joined = await row<{ id: string; userId: string }>(`SELECT "id", "userId" FROM "people" WHERE "isMember" AND "userId" IS NOT NULL`);
  await row(`UPDATE "people" SET "userId" = NULL WHERE "id" = ANY($1::uuid[])`, [joined.map((x) => x.id)]);
  const theirs = `e2e_t38m${tag}@example.com`;
  const taken = `e2e_t38z${tag}@example.com`;
  const member = (await one<{ name: string }>(`SELECT "name" FROM "member"`)).name;
  const other = await idOf(`INSERT INTO "user" ("id","name","email","username","displayUsername","role","updatedAt") VALUES (gen_random_uuid()::text, $1, $2, $2, $2, 'office', now()) RETURNING "id"`, [`E2E T38 other ${tag}`, taken]);
  const marked = await idOf(`INSERT INTO "people" ("id","name","role","isMember","userId","updatedAt") VALUES (uuidv7(), $1, 'staff', true, $2, now()) RETURNING "id"`, [`E2E T38 marked ${tag}`, other]);
  const namesake = await idOf(`INSERT INTO "people" ("id","name","role","updatedAt") VALUES (uuidv7(), $1, 'staff', now()) RETURNING "id"`, [member]);
  try {
    await row(`UPDATE "people" SET "userId" = NULL WHERE "id" = $1::uuid`, [marked]);
    await lets(false);
    const office = await signedInPage(browser, "two");
    await office.goto("/settings/member");
    await expect(office.locator("#name:visible, #post:visible").first()).toBeVisible();
    await expect(office.getByLabel("Mail ID", { exact: true })).toHaveCount(0);
    const ga = await signedInPage(browser, "ga");
    await ga.goto(`/settings/logins/${await idOf(`SELECT "id" FROM "user" WHERE "username" = $1`, [two])}`);
    await ga.locator("summary", { hasText: "This login may" }).click();
    await ga.getByLabel(/^Add the .+ login/).check();
    await ga.locator("form:visible").filter({ has: ga.getByLabel("Add new people") }).getByRole("button", { name: "Save", exact: true }).dblclick();
    await expect.poll(async () => (await one<{ m: boolean }>(`SELECT "addsMember" AS m FROM "user" WHERE "username" = $1`, [two])).m).toBe(true);
    const add = async (name: string, before?: () => Promise<unknown>) => {
      await office.goto("/settings/member");
      await office.getByLabel("Mail ID", { exact: true }).fill(name);
      await office.getByLabel("Password", { exact: true }).fill(`pw-${tag}-Mm7!xx`);
      await before?.();
      await office.getByRole("button", { name: "Add login" }).dblclick();
    };
    const says = (t: string | RegExp) => expect(office.getByText(t).filter({ visible: true }).first()).toBeVisible();
    // Not told that somebody has this name.
    await add(taken);
    await says("This mail ID cannot be used here. Give another one.");
    // The member got a login meanwhile (or the request was made by hand): no second one.
    await add(theirs, () => row(`UPDATE "people" SET "userId" = $2 WHERE "id" = $1::uuid`, [marked, other]));
    await says(/^A login for the .+ cannot be added here\.$/);
    expect(await row(`SELECT 1 FROM "user" WHERE "username" = $1`, [theirs])).toHaveLength(0);
    // Somebody who only has the same name keeps their own row; the marked one gets the login.
    await row(`UPDATE "people" SET "userId" = NULL, "active" = false WHERE "id" = $1::uuid`, [marked]);
    await add(theirs);
    await expect.poll(async () => (await row(`SELECT 1 FROM "user" WHERE "username" = $1 AND "alertLabel" = 'executive'`, [theirs])).length).toBe(1);
    expect(await one(`SELECT "userId", "isMember" FROM "people" WHERE "id" = $1::uuid`, [namesake])).toEqual({ userId: null, isMember: null });
    // Added, and from then on not theirs to change: no password, no devices, no deleting.
    await office.reload();
    await expect(office.locator("#name:visible, #post:visible").first()).toBeVisible();
    await expect(office.getByLabel("Mail ID", { exact: true })).toHaveCount(0);
    await expect(office.getByTestId("login-devices")).toHaveCount(0);
    await expect(office.getByText(theirs)).toHaveCount(0);
    expect(await office.content()).not.toMatch(/Global Admin/i);
  } finally {
    await lets(false);
    await row(`UPDATE "people" SET "userId" = NULL, "isMember" = false, "active" = false, "name" = 'E2E T38 was ' || "id" WHERE "id" = ANY($1::uuid[])`, [[marked, namesake]]);
    await row(`UPDATE "user" SET "active" = false WHERE "id" = $1`, [other]);
    await row(`UPDATE "people" SET "userId" = NULL WHERE "userId" = (SELECT "id" FROM "user" WHERE "username" = $1)`, [theirs]);
    await row(`UPDATE "user" SET "active" = false, "alertLabel" = 'none' WHERE "username" = $1`, [theirs]);
    for (const j of joined) await row(`UPDATE "people" SET "userId" = $2 WHERE "id" = $1::uuid`, [j.id, j.userId]);
    if (was[0]) await row(`UPDATE "user" SET "alertLabel" = 'executive' WHERE "id" = $1`, [was[0].id]);
  }
});

test("a vehicle: its offices, its photo, and what is refused", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const place = async (n: string) => idOf(`INSERT INTO "places" ("id","name","updatedAt") VALUES (uuidv7(), $1, now()) RETURNING "id"`, [`E2E T38 ${n} ${tag}`]);
  const base = async (n: string, kind = "office") => idOf(`INSERT INTO "member_bases" ("id","kind","label","placeId") VALUES (uuidv7(), $1, $2, $3::uuid) RETURNING "id"`, [kind, `E2E T38 ${n} ${tag}`, await place(n)]);
  const [a, b, home] = [await base("Kollam"), await base("Delhi"), await base("house", "home")];
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto("/settings/people/new?kind=vehicle");
  // Homes are not offices.
  await expect(page.locator(`input[name=office][value="${home}"]`)).toHaveCount(0);
  await page.getByLabel("Name", { exact: true }).fill(`E2E T38 car ${tag}`);
  await page.locator("#file").setInputFiles({ name: "car.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
  await page.getByLabel(`E2E T38 Kollam ${tag}`).check();
  await page.getByLabel(`E2E T38 Delhi ${tag}`).check();
  await page.getByRole("button", { name: "Add a vehicle" }).click();
  await expect(page.locator(".form-answer[role=alert]:visible")).toBeVisible();
  expect(await row(`SELECT 1 FROM "vehicles" WHERE "name" = $1`, [`E2E T38 car ${tag}`])).toHaveLength(0);
  await page.locator("#file").setInputFiles({ name: "car.png", mimeType: "image/png", buffer: await png(200) });
  await page.getByRole("button", { name: "Add a vehicle" }).dblclick();
  await page.waitForURL(/\/settings\/people\/vehicle\/[\w-]{36}$/);
  const id = page.url().split("/").pop()!;
  const offices = async () => (await row<{ b: string }>(`SELECT "baseId" AS b FROM "vehicle_offices" WHERE "vehicleId" = $1::uuid`, [id])).map((x) => x.b).sort();
  expect(await offices()).toEqual([a, b].sort());
  const photo = page.locator("img.car-photo:visible");
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  // The list shows the offices; a visitor gets nothing.
  await page.goto("/settings/people");
  const line = page.getByRole("link", { name: new RegExp(`E2E T38 car ${tag}`) });
  await expect(line).toContainText(`E2E T38 Kollam ${tag}`);
  await expect(line.locator("img.row-face")).toBeVisible();
  const nobody = await pwRequest.newContext({ baseURL });
  expect((await nobody.get(`/api/vehicle-photo/${id}`)).status()).toBe(401);
  const got = await page.request.get(`/api/vehicle-photo/${id}`);
  expect(got.headers()["content-security-policy"]).toContain("sandbox");
  expect((await page.request.get(`/api/vehicle-photo/${a}`)).status()).toBe(404);
  expect((await page.request.get(`/api/vehicle-photo/..%2F..%2Fx`)).status()).toBe(404);

  // Changed: one office less (and a home put in by hand is not taken), another photo; then the photo goes.
  const key = async () => (await one<{ k: string | null }>(`SELECT "photoKey" AS k FROM "vehicles" WHERE "id" = $1::uuid`, [id])).k;
  const first = await key();
  await page.goto(`/settings/people/vehicle/${id}`);
  await page.locator("form.form-card:visible #file").first().setInputFiles({ name: "car.png", mimeType: "image/png", buffer: await png(20) });
  await page.getByLabel(`E2E T38 Delhi ${tag}`).uncheck();
  // A field of its own: React puts the value of its own box back when it draws the form again.
  await page.locator("form.form-card:visible").first().evaluate((f, h) => {
    const extra = Object.assign(document.createElement("input"), { type: "hidden", name: "office", value: h });
    f.append(extra);
  }, home);
  expect(await page.locator("form.form-card:visible").first().evaluate((f) => new FormData(f as HTMLFormElement).getAll("office"))).toEqual([a, home]);
  await page.getByRole("button", { name: "Save", exact: true }).first().dblclick();
  await expect.poll(key).not.toBe(first);
  expect(await offices()).toEqual([a]);
  await page.reload();
  await page.getByRole("button", { name: "Remove the photo" }).click();
  await page.getByRole("button", { name: "OK", exact: true }).filter({ visible: true }).click();
  await expect.poll(key).toBeNull();
  await expect(page.locator("img.car-photo:visible")).toHaveCount(0);

  // The only office there is counts by itself.
  const others = await row<{ id: string }>(`UPDATE "member_bases" SET "endedAt" = ${NOW} WHERE "kind" = 'office' AND "endedAt" IS NULL AND "id" <> $1::uuid RETURNING "id"`, [b]);
  try {
    await page.goto("/settings/people/new?kind=vehicle");
    await expect(page.getByText(`Office: E2E T38 Delhi ${tag}`)).toBeVisible();
    await page.getByLabel("Name", { exact: true }).fill(`E2E T38 second ${tag}`);
    await page.getByRole("button", { name: "Add a vehicle" }).click();
    await page.waitForURL(/\/settings\/people\/vehicle\/[\w-]{36}$/);
    expect(await row(`SELECT o."baseId" AS b FROM "vehicle_offices" o JOIN "vehicles" v ON v."id" = o."vehicleId" WHERE v."name" = $1`, [`E2E T38 second ${tag}`])).toEqual([{ b }]);
  } finally {
    await row(`UPDATE "member_bases" SET "endedAt" = NULL WHERE "id" = ANY($1::uuid[])`, [others.map((x) => x.id)]);
  }
  clean();
});

test("the ride link takes a photo of the vehicle: pictures only, seen by the office only, gone with a no", async ({ browser, baseURL }) => {
  test.setTimeout(420_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const legFor = (n: string) => idOf(`INSERT INTO "trip_legs" ("id", "position", "mode", "carrier", "fromText", "toText", "departsAt", "arrivesAt", "rideState", "updatedAt") VALUES (uuidv7(), 1, 'flight', '6E 38', 'Kochi', $1, now() + interval '3 hours', now() + interval '6 hours', 'asked', now()) RETURNING "id"`, [`${n} T38 ${tag}`]);
  const make = async (leg: string) => {
    await page.goto(`/tickets/${leg}`);
    await page.getByRole("button", { name: "Link to send the driver’s details" }).click();
    const sheet = page.getByRole("dialog", { name: "Link to send the driver’s details" });
    await sheet.getByRole("button").filter({ hasText: /link/i }).click();
    return sheet.getByRole("textbox").inputValue();
  };
  const outside = await browser.newContext({ viewport: { width: 360, height: 800 }, baseURL });
  const visitor = await outside.newPage();
  const cleanOut = noConsoleErrors(visitor);
  const fill = async (url: string, name: string) => {
    await visitor.goto(url);
    await visitor.getByLabel("Driver’s name").fill(name);
    await visitor.getByLabel("Driver’s phone").fill("9876500039");
    await visitor.getByLabel("Vehicle and number").fill(`Dzire ${name}`);
  };
  const send = () => visitor.getByRole("button", { name: "Send", exact: true });
  const sent = () => visitor.getByRole("heading", { name: "Sent. Thank you." }).or(visitor.locator(".form-answer.is-ok"));

  const leg = await legFor("Delhi");
  const url = await make(leg);
  await fill(url, "Ravi");
  // A PDF, and something that only says it is a picture.
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
  for (const buffer of [pdf, Buffer.from("<script>alert(1)</script>")]) {
    await visitor.locator("#file").setInputFiles({ name: "x.png", mimeType: "image/png", buffer });
    await send().click();
    await expect(visitor.locator(".form-answer.is-error")).toBeVisible();
    await visitor.waitForTimeout(300);
  }
  expect(await row(`SELECT 1 FROM "ride_links" WHERE "legId" = $1::uuid AND "usedAt" IS NOT NULL`, [leg])).toHaveLength(0);
  await visitor.locator("#file").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: await png(120) });
  await send().dblclick();
  await expect(sent()).toBeVisible();
  const link = await one<{ id: string; k: string }>(`SELECT "id", "photoKey" AS k FROM "ride_links" WHERE "legId" = $1::uuid AND "usedAt" IS NOT NULL`, [leg]);
  expect(link.k).toMatch(/^[0-9a-f-]{36}\.png$/);
  // The one who sent it cannot open it any more; nobody can without a login.
  expect((await visitor.request.get(`/api/vehicle-photo/${link.id}`)).status()).toBe(401);
  await page.goto(`/tickets/${leg}`);
  const sentIn = page.getByRole("group", { name: "Sent in through the link" });
  await expect(sentIn.locator("img.car-photo")).toBeVisible();
  await sentIn.getByRole("button", { name: "Yes, this one" }).dblclick();
  await expect(sentIn).toBeHidden();
  await expect(page.locator("#ride:visible img.car-photo")).toBeVisible();
  expect(await one(`SELECT l."ridePhotoKey" = $2 AS moved, r."photoKey" AS k FROM "trip_legs" l JOIN "ride_links" r ON r."legId" = l."id" AND r."usedAt" IS NOT NULL WHERE l."id" = $1::uuid`, [leg, link.k])).toEqual({ moved: true, k: null });

  // Three hours before it leaves nobody can have got on; an hour before, somebody may.
  const got = page.getByRole("button", { name: "Tap once they got on" });
  await expect(got).toHaveCount(0);
  await row(`UPDATE "trip_legs" SET "departsAt" = ${NOW} + interval '50 minutes' WHERE "id" = $1::uuid`, [leg]);
  await page.reload();
  await expect(got).toBeVisible();

  // Another vehicle is written in: the photo of the first one goes.
  await page.getByRole("button", { name: "Change who fetches them" }).click();
  const ride = page.getByRole("dialog", { name: /^Vehicle in / });
  await ride.getByLabel("Vehicle and number").fill("Innova DL 1");
  await ride.getByRole("button", { name: /^Save/ }).click();
  await expect(page.locator("#ride:visible img.car-photo")).toHaveCount(0);
  expect((await page.request.get(`/api/vehicle-photo/${leg}`)).status()).toBe(404);

  // Said no: the photo goes with the number.
  const second = await legFor("Mumbai");
  await fill(await make(second), "Joy");
  await visitor.locator("#file").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: await png(60) });
  await send().click();
  await expect(sent()).toBeVisible();
  await page.goto(`/tickets/${second}`);
  await sentIn.getByRole("button").last().click();
  await page.getByRole("button", { name: "OK", exact: true }).filter({ visible: true }).click();
  await expect(sentIn).toBeHidden();
  expect(await one(`SELECT "photoKey" AS k, "answerSealed" AS a FROM "ride_links" WHERE "legId" = $1::uuid`, [second])).toEqual({ k: null, a: null });
  clean();
  cleanOut();
  await outside.close();
});

test("the link icon on Add programme makes a link to send, and what was typed stays", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await signedInPage(browser, "two");
  const clean = noConsoleErrors(page);
  await page.goto("/programmes/new");
  const title = page.locator("#title:visible");
  await title.fill(`E2E T38 typed ${tag}`);
  await page.getByRole("button", { name: "Send a link instead" }).click();
  const sheet = page.getByRole("dialog", { name: "Send a link instead" });
  const make = async () => {
    await sheet.locator(".kind-chip").first().click();
    await sheet.getByRole("button", { name: "Make the link" }).dblclick();
    return sheet.getByLabel("Address of the link").inputValue();
  };
  const url = await make();
  expect(url).toMatch(/\/add\/[\w-]{32}/);
  await expect(sheet.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", /wa\.me|whatsapp/);
  await sheet.locator(".here-btn").click();
  expect(await make()).not.toBe(url);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(title).toHaveValue(`E2E T38 typed ${tag}`);
  // The page behind it opens without a login.
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(url);
  await expect(guest.getByRole("heading").first()).toBeVisible();
  await expect(guest).toHaveURL(/\/add\//);
  await guest.context().close();
  await row(`UPDATE "organiser_links" SET "endedAt" = ${NOW} WHERE "createdById" = (SELECT "id" FROM "user" WHERE "username" = $1) AND "usedAt" IS NULL AND "endedAt" IS NULL`, [login("two").username]);
  clean();
});
