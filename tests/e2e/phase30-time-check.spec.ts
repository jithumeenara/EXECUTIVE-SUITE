import { expect, test, type Page } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// Update 8 (owner, 26 Dec 2026; DECISIONS 98-101): the first programme of a day is checked against the
// evening before, a road nobody drives, the office's own km for one road only, "40 minutes are enough",
// and a whole session of the house changed at once.

const tag = Math.random().toString(36).slice(2, 8);
const name = (s: string) => `E2E T30 ${s} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[]) => String((await row(sql, p))[0].id);
const M = "2027-06"; // Far from the days other tests use, and within a year for the session.
const day = (d: number) => `${M}-${String(d).padStart(2, "0")}`;
const place = (n: string, lat: number, lng: number) => id(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING "id"`, [name(n), lat, lng]);
const add = (n: string, from: string, to: string, placeId: string | null, kind = "official") =>
  id(`INSERT INTO "programmes" ("id","kind","title","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3::timestamp - interval '330 minutes', $4::timestamp - interval '330 minutes', $5::uuid, now()) RETURNING "id"`, [kind, name(n), from, to, placeId]);
const one = async (x: string) => (await row(`SELECT to_char("startsAt" + interval '330 minutes', 'HH24:MI') AS "from", to_char("endsAt" + interval '330 minutes', 'HH24:MI') AS "until", "endSaid", "status" FROM "programmes" WHERE "id" = $1::uuid`, [x]))[0];
const mark = (page: Page) => page.locator(".clash-mark:visible");
const wide = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
let post = "";

test.use({ actionTimeout: 20_000 });
const clean = async () => {
  await row(`DELETE FROM "trip_legs" WHERE "carrier" IN ('AI 512', 'AI 777') AND "departsAt" BETWEEN $1::date AND $1::date + 31`, [day(1)]);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T30 %' OR ("kind" = 'parliament' AND "startsAt" BETWEEN $1::date - 1 AND $1::date + 31)`, [day(1)]);
  await row(`DELETE FROM "places" WHERE "name" LIKE 'E2E T30 %'`);
  await row(`DELETE FROM "works" WHERE "name" LIKE 'E2E T30 %'`);
  await row(`DELETE FROM "fund_categories" WHERE "fundId" IN (SELECT "id" FROM "funds" WHERE "name" LIKE 'E2E T30 %')`);
  await row(`DELETE FROM "funds" WHERE "name" LIKE 'E2E T30 %'`);
};
test.beforeAll(async () => {
  await clean();
  post = String((await row(`SELECT "post" FROM "member" WHERE "id" = 1`))[0].post);
  await row(`UPDATE "member" SET "post" = 'LS' WHERE "id" = 1`);
});
// Days other files left behind here (test database only) would be one more clash.
test.beforeAll(async () => {
  await row(`DELETE FROM "programmes" WHERE "startsAt" >= '2027-06-01' AND "startsAt" < '2027-07-01' AND ("title" LIKE 'E2E %' OR "title" LIKE 'Crew %')`);
});
test.afterAll(async () => {
  await row(`UPDATE "member" SET "post" = $1 WHERE "id" = 1`, [post]);
  await clean();
});

test("the first of a day is checked against the evening before, and the time says its day", async ({ browser }) => {
  test.setTimeout(240_000);
  const south = await place("south", 8.5, 76.95);
  const north = await place("north", 11.5, 75.6); // some 450 km by road
  await add("evening", `${day(2)} 21:00`, `${day(2)} 22:00`, south);
  const b = await add("early", `${day(3)} 07:00`, `${day(3)} 08:00`, north);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/calendar/${day(3)}`);
  await expect(mark(page)).toHaveCount(1);
  await mark(page).click();
  const pop = page.getByRole("alertdialog", { name: "These two do not fit" });
  await expect(pop).toContainText(new RegExp(`late for ${name("early")}`));
  await expect(pop).toContainText(name("evening"));
  await expect(pop).toContainText("02/06");
  await wide(page);
  await page.keyboard.press("Escape");
  // Later that day it fits: they set out in the night or the evening before, and the date is said.
  await row(`UPDATE "programmes" SET "startsAt" = "startsAt" + interval '10 hours', "endsAt" = "endsAt" + interval '10 hours' WHERE "id" = $1::uuid`, [b]);
  await page.reload();
  await expect(page.locator(`a[href="/programmes/${b}"]:visible`)).toBeVisible();
  await expect(mark(page)).toHaveCount(0);

  // Saving one asks the same: early on the day after an evening far away.
  await page.goto(`/programmes/${b}/edit`);
  await page.locator("#start").fill("6:00 am");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toContainText("clashes with the day");
  await expect(page.getByRole("alertdialog")).toContainText(name("evening"));
  expect((await one(b)).from).toBe("17:00");
  errors();
});

test("too far by car: no 'leave at', the ticket instead; with a flight it is answered", async ({ browser }) => {
  test.setTimeout(240_000);
  const kerala = await place("kerala", 9.0, 76.6);
  const delhi = await place("delhi", 28.6172, 77.2082);
  const home = await add("at home", `${day(28)} 10:00`, `${day(28)} 11:00`, kerala);
  // A work under the way through the middle of India: nobody drives past it.
  const fund = await id(`INSERT INTO "funds" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [name("fund")]);
  const cat = await id(`INSERT INTO "fund_categories" ("id","fundId","name","updatedAt") VALUES (gen_random_uuid(), $1::uuid, 'roads', now()) RETURNING "id"`, [fund]);
  for (const [n, lat, lng] of [["middle", 18.8, 76.9], ["beside", 9.01, 76.61]] as const) await row(`INSERT INTO "works" ("id","categoryId","name","fy","since","sanctioned","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, 2026, '2026-04-01', 50000000, $3, $4, now())`, [cat, name(n), lat, lng]);
  const p = await add("up there", `${day(28)} 20:00`, `${day(28)} 21:00`, delhi);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/calendar/${day(28)}`);
  const line = page.locator(`.tl-way:has(+ a[href="/programmes/${p}"])`);
  await expect(line).toContainText("Too far by car");
  await expect(line).not.toContainText("Leave at");
  await expect(page.locator(".day-body")).toContainText(name("beside"));
  await expect(page.locator(".day-body")).not.toContainText(name("middle"));
  await mark(page).click();
  await expect(page.getByRole("alertdialog").getByRole("link", { name: "Add a flight or train" })).toBeVisible();
  await expect(page.getByRole("alertdialog")).not.toContainText("are enough");
  await wide(page);
  await page.keyboard.press("Escape");
  await line.getByRole("link", { name: "Add a flight or train" }).click();
  await page.waitForURL(new RegExp(`/programmes/${p}/trip\\?add=flight`));
  const trip = await id(`INSERT INTO "trips" ("id","programmeId","updatedAt") VALUES (gen_random_uuid(), $1::uuid, now()) RETURNING "id"`, [p]);
  await row(`INSERT INTO "trip_legs" ("id","position","tripId","mode","carrier","fromText","toText","departsAt","arrivesAt","updatedAt") VALUES (gen_random_uuid(), 1, $1::uuid, 'flight', 'AI 512', 'Kochi', 'Delhi', $2::timestamp - interval '330 minutes', $3::timestamp - interval '330 minutes', now())`, [trip, `${day(28)} 14:30`, `${day(28)} 17:30`]);
  await page.goto(`/calendar/${day(28)}`);
  await expect(page.locator(`a[href="/programmes/${p}"]:visible`)).toBeVisible();
  await expect(page.locator(".day-body")).not.toContainText("Too far by car");
  await expect(mark(page)).toHaveCount(0);
  // The ticket hangs on the programme they fly from, or on none: it is still how they come.
  for (const on of [home, null]) {
    const t = on ? await id(`INSERT INTO "trips" ("id","programmeId","updatedAt") VALUES (gen_random_uuid(), $1::uuid, now()) RETURNING "id"`, [on]) : null;
    await row(`UPDATE "trip_legs" SET "tripId" = $1::uuid WHERE "carrier" = 'AI 512'`, [t]);
    await page.reload();
    await expect(page.locator(`a[href="/programmes/${p}"]:visible`)).toBeVisible();
    await expect(page.locator(".day-body")).not.toContainText("Too far by car");
    await expect(mark(page)).toHaveCount(0);
  }
  errors();
});

test("so many minutes are enough: said on the mark, said again as it was, and said while saving", async ({ browser }) => {
  test.setTimeout(300_000);
  const near = await place("near", 9.0, 76.6);
  const off = await place("off", 9.25, 76.6);
  const a = await add("opening", `${day(8)} 10:00`, `${day(8)} 11:00`, near);
  const b = await add("conference", `${day(8)} 11:30`, `${day(8)} 12:30`, off);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/calendar/${day(8)}`);
  await mark(page).click();
  const pop = page.getByRole("alertdialog", { name: "These two do not fit" });
  await expect(pop).toContainText(`To be at ${name("conference")} in time, leave ${name("opening")} at 10:`);
  await wide(page);
  // "No": then the ways to change one of the two.
  await pop.getByRole("button", { name: "No, more is needed" }).click();
  await expect(pop.getByRole("link", { name: "Change the time of the next one" })).toHaveAttribute("href", `/programmes/${b}/edit`);
  await pop.getByRole("button", { name: "OK", exact: true }).click();
  expect(await one(a)).toMatchObject({ until: "11:00", endSaid: false });
  await mark(page).click();
  await pop.getByRole("button", { name: /are enough, leave at 10:/ }).dblclick();
  await expect.poll(async () => (await one(a)).endSaid).toBe(true);
  const said = String((await one(a)).until);
  expect(said).toMatch(/^10:/);
  await expect(mark(page)).toHaveCount(0);
  const chip = page.locator(".said-mark:visible");
  await expect(chip).toContainText("are enough");
  await wide(page);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'programme.enough'`, [a])).toHaveLength(1);
  await chip.click();
  await page.getByRole("alertdialog", { name: "Said by the office" }).getByRole("button", { name: "Count an hour again" }).click();
  await expect.poll(async () => (await one(a)).endSaid).toBe(false);
  expect(await one(a)).toMatchObject({ until: "11:00" });
  await expect(mark(page)).toHaveCount(1);

  // While saving: the same question, and the answer goes with the save.
  await page.goto(`/programmes/${b}/edit`);
  await page.locator("#start").fill("11:35 am");
  const save = page.getByRole("button", { name: "Save", exact: true });
  await save.click();
  const ask = page.getByRole("alertdialog").filter({ hasText: "clashes with the day" });
  await expect(ask).toContainText(`leave ${name("opening")} at 10:`);
  expect((await one(b)).from).toBe("11:30");
  await ask.getByRole("button", { name: /are enough, leave at 10:/ }).dblclick();
  await page.waitForURL(new RegExp(`/programmes/${b}$`));
  expect((await one(b)).from).toBe("11:35");
  expect((await one(a)).endSaid).toBe(true);
  errors();
});

test("km typed for one road do not count when another programme comes in between", async ({ browser }) => {
  test.setTimeout(240_000);
  const x = await place("x", 9.0, 76.6);
  const y = await place("y", 9.3, 76.6);
  const z = await place("z", 9.32, 76.62);
  await add("one", `${day(10)} 09:00`, `${day(10)} 10:00`, x);
  const p = await add("two", `${day(10)} 14:00`, `${day(10)} 15:00`, y);
  const page = await signedInPage(browser, "one");
  await page.goto(`/programmes/${p}?tab=travel`);
  await page.locator(".trip:visible button[aria-haspopup=dialog], .trip:visible .trip-card").first().click();
  const sheet = page.locator("dialog.sheet[open]");
  const km = sheet.locator("#trip-km");
  if (!(await km.isVisible())) await sheet.locator("details:has(#trip-km) > summary").click();
  await km.fill("77");
  await sheet.locator("button[type=submit]").click();
  await expect.poll(async () => (await row(`SELECT "ownKm" FROM "trips" WHERE "programmeId" = $1::uuid`, [p]))[0]?.ownKm).toBe(77);
  await page.goto(`/calendar/${day(10)}`);
  const line = page.locator(`.tl-way:has(+ a[href="/programmes/${p}"])`);
  await expect(line).toContainText("77 km");
  const mid = await add("between", `${day(10)} 12:00`, `${day(10)} 13:00`, z);
  await page.reload();
  await expect(line).toBeVisible();
  await expect(line).not.toContainText("77 km");
  // Gone again: what was typed for that road is there still.
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = $1::uuid`, [mid]);
  await page.reload();
  await expect(line).toContainText("77 km");
});

test("a whole session at once: other hours, a day left out, longer; a ticket is asked about", async ({ browser }) => {
  test.setTimeout(300_000);
  const ids: string[] = [];
  for (const d of [14, 15, 16, 17]) ids.push(await add(`sitting ${d}`, `${day(d)} 11:00`, `${day(d)} 18:00`, null, "parliament"));
  const trip = await id(`INSERT INTO "trips" ("id","programmeId","updatedAt") VALUES (gen_random_uuid(), $1::uuid, now()) RETURNING "id"`, [ids[3]]);
  await row(`INSERT INTO "trip_legs" ("id","position","tripId","mode","carrier","fromText","toText","departsAt","arrivesAt","updatedAt") VALUES (gen_random_uuid(), 1, $1::uuid, 'flight', 'AI 777', 'Delhi', 'Kochi', $2::timestamp - interval '330 minutes', $3::timestamp - interval '330 minutes', now())`, [trip, `${day(17)} 20:30`, `${day(17)} 23:30`]);
  const all = () => row(`SELECT to_char("startsAt" + interval '330 minutes', 'DD HH24:MI') AS "from", to_char("endsAt" + interval '330 minutes', 'HH24:MI') AS "until", "status" FROM "programmes" WHERE "kind" = 'parliament' AND "startsAt" BETWEEN $1::date AND $2::date ORDER BY "startsAt"`, [day(12), day(24)]).then((r) => r.map((x) => `${x.from}-${x.until} ${x.status}`));
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/programmes/${ids[1]}`);
  const open = page.getByRole("button", { name: "Change the whole session" });
  await open.click();
  const sheet = page.getByRole("dialog", { name: "Change the whole session" });
  await expect(sheet.locator("#from")).toHaveValue(day(14));
  await expect(sheet.locator("#until")).toHaveValue(day(17));
  await expect(sheet.locator(".session-day")).toHaveCount(4);
  await wide(page);
  await sheet.locator("#time").fill("10:00 am");
  await sheet.locator("#until").fill(day(18));
  await expect(sheet.locator(".session-day")).toHaveCount(5);
  await sheet.locator(`input[name=sits][value="${day(15)}"]`).uncheck();
  await sheet.getByRole("button", { name: /16\/06\/2027.*another time/ }).click();
  await sheet.locator(`#time-${day(16)}`).fill("2:00 pm");
  await sheet.locator(`#end-${day(16)}`).fill("8:00 pm");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  // The day with a ticket would change: nothing is saved before that is said.
  const pop = page.getByRole("alertdialog");
  await expect(pop).toContainText("Look at these first");
  await expect(pop).toContainText("AI 777");
  expect(await all()).toEqual(["14 11:00-18:00 planned", "15 11:00-18:00 planned", "16 11:00-18:00 planned", "17 11:00-18:00 planned"]);
  await wide(page);
  await pop.getByRole("button", { name: "Save anyway" }).dblclick();
  await expect.poll(all).toEqual(["14 10:00-18:00 planned", "15 11:00-18:00 cancelled", "16 14:00-20:00 planned", "17 10:00-18:00 planned", "18 10:00-18:00 planned"]);
  await expect(sheet).toHaveCount(0);

  // The day left out is not lost: ticked again, the same one comes back.
  await page.goto(`/calendar/${day(18)}`);
  await open.click();
  await expect(sheet.locator(`input[name=sits][value="${day(15)}"]`)).not.toBeChecked();
  await expect(sheet.locator(`#time-${day(16)}`)).toHaveValue("2:00 PM");
  await sheet.locator(`input[name=sits][value="${day(15)}"]`).check();
  // Somebody else changed a day since this was opened: refused, nothing is written over.
  await row(`UPDATE "programmes" SET "version" = "version" + 1 WHERE "id" = $1::uuid`, [ids[0]]);
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(pop).toContainText("Somebody changed this meanwhile");
  expect((await one(ids[1])).status).toBe("cancelled");
  await page.reload();
  await open.click();
  await sheet.locator(`input[name=sits][value="${day(15)}"]`).check();
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await one(ids[1])).status).toBe("planned");
  expect(await all()).toHaveLength(5);

  // Every day unticked is not a session: refused.
  await expect(sheet).toHaveCount(0);
  await page.goto(`/calendar/${day(18)}`);
  await open.click();
  for (const b of await sheet.locator("input[name=sits]").all()) await b.uncheck();
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(pop).toContainText("No day is left");
  expect((await all()).filter((x) => x.endsWith("planned"))).toHaveLength(5);
  errors();
});
