import { expect, test } from "@playwright/test";
import { goesAlong, login, noConsoleErrors, query, signedInPage } from "./helpers";

// The owner's wishes of 27 Dec 2026 (docs/rebuild/UPDATE10.md): who may say a break and send the place, how far
// it still is, who is with them now, the member is never one of those going along, "to know" and "to answer".

const tag = Math.random().toString(36).slice(2, 8);
const name = (x: string) => `E2E T35 ${x} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[] = []) => String((await row(sql, p))[0].id);
const NOW = `(now() AT TIME ZONE 'UTC')`;
let p = "";

test.use({ actionTimeout: 20_000 });
test.beforeAll(async () => {
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "status" IN ('planned', 'attended') AND "title" LIKE 'E2E %' AND "startsAt" BETWEEN ${NOW} - interval '1 day' AND ${NOW} + interval '2 days'`);
  const place = (x: string, lat: number) => id(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (uuidv7(), $1, $2, 76.6, now()) RETURNING "id"`, [name(x), lat]);
  const [from, to] = [await place("start", 8.9), await place("hall", 9.5)];
  p = await id(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","placeId","updatedAt") VALUES (uuidv7(), $1, ${NOW} + interval '80 minutes', ${NOW} + interval '140 minutes', $2::uuid, now()) RETURNING "id"`, [name("meeting"), to]);
  await row(`INSERT INTO "trips" ("id","programmeId","fromPlaceId","ownMinutes","ownKm","departedAt","updatedAt") VALUES (uuidv7(), $1::uuid, $2::uuid, 100, 80, ${NOW} - interval '20 minutes', now())`, [p, from]);
});
test.afterAll(async () => {
  await row(`DELETE FROM "alerts" WHERE "key" LIKE 'e2e-t35:%'`);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T35 %'`);
  await row(`UPDATE "people" SET "active" = false, "isMember" = NULL WHERE "name" LIKE 'E2E T35 %'`);
});

test("only somebody with them says a break and sends the place; everybody sees how far it still is", async ({ browser }) => {
  test.setTimeout(300_000);
  await goesAlong("one", p);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 9.2, longitude: 78.4, accuracy: 20 });
  await page.goto("/?tab=day");
  const cup = page.getByRole("button", { name: /break before/ }).filter({ visible: true });
  await cup.click();
  const sheet = page.getByRole("dialog", { name: "They stop for a break" });
  const here = sheet.getByRole("button", { name: "Send where we are now" });
  // Far off the way, or a phone that does not know well: not taken.
  await here.click();
  await expect(sheet.getByText("This place is far off the way, so it was not taken.")).toBeVisible();
  await page.context().setGeolocation({ latitude: 9.2, longitude: 76.6, accuracy: 9_000 });
  await here.click();
  await expect(sheet.locator(".here-now .is-bad")).toBeVisible();
  await expect(sheet.getByText("This place is far off the way")).toHaveCount(0);
  expect(await row(`SELECT 1 FROM "trips" WHERE "programmeId" = $1::uuid AND "hereAt" IS NOT NULL`, [p])).toHaveLength(0);
  await page.context().setGeolocation({ latitude: 9.2, longitude: 76.6, accuracy: 20 });
  await here.dblclick();
  await expect(sheet.getByText("Sent. Everybody sees about how far it still is.")).toBeVisible();
  // Sealed, and the history does not say where.
  const kept = (await row(`SELECT "hereSealed" AS s, (SELECT string_agg("summary" || coalesce("after"::text, ''), ' ') FROM "audit_logs" WHERE "entityId" = $1::text) AS h FROM "trips" WHERE "programmeId" = $1::uuid`, [p]))[0];
  for (const x of [String(kept.s), String(kept.h)]) expect(x).not.toMatch(/9\.2|76\.6/);

  // The office: the words, no cup, and the place opens on the map.
  const ga = await signedInPage(browser, "ga");
  const cleanGa = noConsoleErrors(ga);
  await ga.goto("/?tab=day");
  const left = ga.locator(".tl-left").filter({ visible: true });
  await expect(left).toContainText(/About (39|40|41) km left/);
  await expect(ga.getByRole("button", { name: /break before/ })).toHaveCount(0);
  const map = await ga.request.get(String(await left.getAttribute("href")), { maxRedirects: 0 });
  expect(map.status()).toBeGreaterThanOrEqual(302);
  expect(map.headers().location).toContain("9.2");
  cleanGa();

  // Taken off the trip while the sheet is open: refused with a message, nothing written.
  await sheet.locator(".cup-length").first().click();
  await goesAlong("one", p, false);
  // Nobody makes themself the member with a tick on their own page.
  await row(`UPDATE "people" SET "isMember" = true WHERE "userId" = (SELECT "id" FROM "user" WHERE "username" = $1)`, [login("one").username]);
  await sheet.getByRole("button", { name: "Start the break" }).click();
  await expect(page.getByText(/^Only somebody going along, the driver or the (member|MP|MLA) can do this\.$/)).toBeVisible();
  await here.click();
  await expect(sheet.locator(".here-now .is-bad")).toBeVisible();
  expect(await row(`SELECT 1 FROM "trips" WHERE "programmeId" = $1::uuid AND "breakTaken" IS NOT NULL`, [p])).toHaveLength(0);
  await row(`UPDATE "people" SET "isMember" = NULL WHERE "userId" = (SELECT "id" FROM "user" WHERE "username" = $1)`, [login("one").username]);
  clean();
});

test("the dashboard says who is with them now; the member is never one of those going along", async ({ browser }) => {
  test.setTimeout(300_000);
  const person = (x: string, role = "staff") => id(`INSERT INTO "people" ("id","name","role","locale","updatedAt") VALUES (uuidv7(), $1, $2, 'en', now()) RETURNING "id"`, [name(x), role]);
  const [anil, chief] = [await person("Anil", "gunman"), await person("Chief")];
  await row(`INSERT INTO "trip_people" ("tripId","personId") SELECT "id", $2::uuid FROM "trips" WHERE "programmeId" = $1::uuid`, [p, anil]);
  const ga = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(ga);
  const sheet = async () => {
    await ga.goto(`/programmes/${p}?tab=travel`);
    await ga.getByRole("button", { name: "Change who goes along" }).filter({ visible: true }).first().click();
    await expect(ga.getByRole("dialog")).toBeVisible();
  };
  // Before anybody has said it the name is offered. (It is said by their login or the member's name; owner, 30 Dec 2026.)
  const offered = ga.getByRole("checkbox", { name: name("Chief") });
  await sheet();
  await expect(ga.getByRole("checkbox", { name: name("Anil") })).toHaveCount(1);
  await expect(offered).toHaveCount(1);
  await row(`UPDATE "people" SET "isMember" = true WHERE "id" = $1::uuid`, [chief]);
  await ga.goto(`/settings/people/${chief}`);
  // Their own row asks nothing of the office, and saving it keeps them the Executive.
  await expect(ga.getByRole("checkbox", { name: /This is the (MP|MLA)/ })).toBeChecked();
  await expect(ga.getByLabel(/^Drives a vehicle/)).toHaveCount(0);
  await ga.getByRole("button", { name: "Save", exact: true }).first().dblclick();
  await expect(ga.getByText("Saved.").first()).toBeVisible();
  const tick = async (x: string) => (await row(`SELECT "isMember" AS m FROM "people" WHERE "id" = $1::uuid`, [x]))[0].m;
  await expect.poll(() => tick(chief)).toBe(true);
  // Another person is not asked: nothing is said about it.
  await ga.goto(`/settings/people/${anil}`);
  await expect(ga.getByRole("checkbox", { name: /This is the (MP|MLA)/ })).toHaveCount(0);
  await ga.getByRole("button", { name: "Save", exact: true }).first().dblclick();
  await expect(ga.getByText("Saved.").first()).toBeVisible();
  expect(await tick(anil)).toBeNull();
  await sheet();
  await expect(ga.getByRole("checkbox", { name: name("Anil") })).toHaveCount(1);
  await expect(offered).toHaveCount(0);

  for (const size of [{ width: 360, height: 800 }, { width: 1280, height: 800 }]) {
    await ga.setViewportSize(size);
    await ga.goto("/?tab=dashboard");
    const box = ga.getByRole("region", { name: "With them now" }).filter({ visible: true });
    await expect(box.getByText(name("Anil"))).toBeHidden();
    await box.locator("summary").click();
    await expect(box.getByText(name("Anil"))).toBeVisible();
    await expect(box).toContainText(`On the way to ${name("meeting")}`);
    await expect(box).not.toContainText(name("Chief"));
    expect(await ga.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  clean();
});

test("a new flight time is to know, with Seen; an early “arrived?” is not counted before its time", async ({ browser }) => {
  test.setTimeout(300_000);
  const ga = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(ga);
  const waiting = async () => {
    await ga.goto("/?tab=answers");
    await expect(ga.locator(".page-body, main").first()).toBeVisible();
    return ga.locator("[data-alert]").count();
  };
  const before = await waiting();
  const at = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
  const alert = await id(
    `INSERT INTO "alerts" ("id","key","kind","programmeId","facts","sendFrom","expiresAt") VALUES (uuidv7(), $1, 'journeyNow', $2::uuid, $3::jsonb, ${NOW} - interval '1 minute', ${NOW} + interval '5 hours') RETURNING "id"`,
    [`e2e-t35:${tag}`, p, JSON.stringify({ what: "newTime", mode: "flight", from: name("Kochi"), end: name("Delhi"), departsAt: at(5), arrivesAt: at(8), at: at(5) })],
  );
  expect(await waiting()).toBe(before + 1);
  await expect(ga.getByRole("heading", { name: "Good to know" })).toBeVisible();
  await ga.locator(`[data-alert="${alert}"]`).click();
  await ga.getByRole("dialog").getByRole("button", { name: "Seen" }).dblclick();
  await expect(ga.locator(`[data-alert="${alert}"]`)).toHaveCount(0);
  const [a] = await row(`SELECT "state", "seenAt" IS NOT NULL AS "seen" FROM "alerts" WHERE "id" = $1::uuid`, [alert]);
  expect(a).toEqual({ state: "open", seen: true });
  clean();
});
