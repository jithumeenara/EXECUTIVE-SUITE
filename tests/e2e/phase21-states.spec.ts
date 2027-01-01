import { expect, test } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// The state of each day, the chosen date's schedule under the month, Parliament days, and who
// answers at the office in Delhi (DECISIONS 56 to 58). The member's post is put back at the end.

const tag = Math.random().toString(36).slice(2, 8);
const name = (s: string) => `E2E T21 ${s} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
// Always ahead and less than a year away: the app takes no session further off than that.
const NOW = new Date().toISOString();
const YEAR = Number(NOW.slice(0, 4));
const month = NOW.slice(5, 7) === "08" ? `${YEAR}-12` : `${NOW.slice(5, 7) < "08" ? YEAR : YEAR + 1}-08`;
const day = (d: number) => `${month}-${String(d).padStart(2, "0")}`;
let post = "";
let base = "";
test.use({ actionTimeout: 20_000 });

async function programme(title: string, on: string, lat: number, lng: number, kind = "official") {
  const place = (await row(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING "id"`, [name(`${title} place`), lat, lng]))[0].id;
  await row(`INSERT INTO "programmes" ("id","title","kind","status","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, $2, 'planned', $3::timestamp, $3::timestamp + interval '1 hour', $4::uuid, now())`, [name(title), kind, `${on}T05:00:00`, place]);
}
const clean = async () => {
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T21 %'`);
  await row(`DELETE FROM "people" WHERE "name" LIKE 'E2E T21 %'`);
  await row(`DELETE FROM "member_bases" WHERE "label" LIKE 'E2E T21 %'`);
  await row(`DELETE FROM "delhi_days" WHERE "day" BETWEEN $1::date AND $2::date`, [day(1), day(31)]);
  await row(`DELETE FROM "programmes" WHERE "kind" = 'parliament' AND "startsAt" BETWEEN $1::date - 1 AND $2::date + 1`, [day(1), day(31)]);
};
test.beforeAll(async () => {
  await clean();
  post = String((await row(`SELECT "post" FROM "member" WHERE "id" = 1`))[0].post);
  await row(`UPDATE "member" SET "post" = 'LS' WHERE "id" = 1`);
  const place = (await row(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, 28.63, 77.22, now()) RETURNING "id"`, [name("Delhi office place")]))[0].id;
  base = String((await row(`INSERT INTO "member_bases" ("id","kind","label","placeId") VALUES (gen_random_uuid(), 'office', $1, $2::uuid) RETURNING "id"`, [name("Delhi office"), place]))[0].id);
});
test.afterAll(async () => {
  await row(`UPDATE "member" SET "post" = $1 WHERE "id" = 1`, [post]);
  await clean();
});

test("each day has the picture of its state; a tap shows that day below, full screen opens it alone", async ({ browser }) => {
  test.setTimeout(240_000);
  await programme("Chennai", day(10), 13.0827, 80.2707);
  await programme("Kollam", day(11), 8.8932, 76.6141);
  await programme("secret", day(12), 12.9716, 77.5946, "private");
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  const cell = (d: number) => page.locator(`.cal-cell[href="/calendar/${day(d)}"]`);
  await page.goto(`/calendar?m=${month}`);
  await expect(cell(10).locator("[data-state=TN]")).toHaveCount(1);
  await expect(cell(10)).toHaveAttribute("aria-label", /Tamil Nadu/);
  await expect(cell(11).locator(".kathakali")).toHaveCount(1);
  // A private programme gives no state away.
  await expect(cell(12).locator(".cal-spot")).toHaveCount(0);

  const below = page.locator(".cal-day");
  await cell(11).click();
  await expect(below).toContainText(name("Kollam"));
  await cell(10).click();
  await expect(below).toContainText(name("Chennai"));
  await expect(below).not.toContainText(name("Kollam"));
  await expect(below).toContainText("Tamil Nadu");
  await expect(page).toHaveURL(new RegExp(`m=${month}&d=${day(10)}`));
  await cell(12).click();
  await expect(below).not.toContainText("secret");
  await cell(10).click();

  await below.getByRole("link", { name: "Open this day on the full screen" }).click();
  await page.waitForURL(new RegExp(`/calendar/${day(10)}$`));
  await expect(page.locator(".day-where")).toContainText("Tamil Nadu");
  await expect(page.locator(".cal-cell:visible")).toHaveCount(0);
  await page.getByRole("link", { name: "Next day" }).click();
  await page.waitForURL(new RegExp(`/calendar/${day(11)}$`));
  await page.getByRole("link", { name: "Back to the calendar" }).click();
  await page.waitForURL(new RegExp(`d=${day(11)}`));
  await expect(page.locator(".cal-day:visible")).toContainText(name("Kollam"));
  // The add button takes the chosen date along.
  await page.locator(".fab:visible").click();
  await expect(page.locator("#date")).toHaveValue(day(11));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  errors();
});

test("a session is added from the calendar; the day before is spent in Delhi; the contact there has a call button", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  const count = async () => (await row(`SELECT (("startsAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')::date::text AS d FROM "programmes" WHERE "kind" = 'parliament' AND "startsAt" BETWEEN $1::date - 1 AND $2::date + 1 ORDER BY 1`, [day(1), day(31)])).map((x) => String(x.d));
  await page.goto(`/calendar?m=${month}&d=${day(16)}`);
  await page.getByRole("button", { name: "Add Parliament to the schedule" }).click();
  const sheet = page.getByRole("dialog", { name: "Add Parliament to the schedule" });
  await sheet.getByLabel("From").fill(day(16));
  await sheet.getByLabel("Until").fill(day(24));
  await sheet.getByRole("button", { name: "Add", exact: true }).dblclick();
  // Programmes other tests left on those days are told first.
  const anyway = page.getByRole("button", { name: "Add anyway" });
  await expect(async () => expect((await count()).length > 5 || (await anyway.isVisible())).toBe(true)).toPass();
  if (await anyway.isVisible()) await anyway.click();
  await expect.poll(async () => (await count()).length).toBeGreaterThan(5);
  const days = await count();
  expect(days.every((d) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()))).toBe(true);
  await page.goto(`/calendar?m=${month}&d=${days[0]}`);
  await expect(page.locator(`.cal-cell[href="/calendar/${days[0]}"] .parliament`)).toHaveCount(1);
  await expect(page.locator(".cal-day")).toContainText("Parliament House, New Delhi");

  // The day starts from the Delhi office, although the usual start is another one.
  await page.goto(`/calendar/${days[0]}`);
  await expect(page.locator(".stay-row").filter({ hasText: "The day starts from" })).toContainText(name("Delhi office"));
  await expect(page.locator(".delhi-who")).toBeVisible();

  // Two people at that office: one in charge only, the one chosen last.
  // Who is in charge is the Global Admin's choice (owner, 30 Dec 2026).
  const ga = await signedInPage(browser, "ga");
  const add = async (who: string, phone: string) => {
    await ga.goto("/settings/people/new?kind=person");
    await ga.getByLabel("Name", { exact: true }).fill(name(who));
    await ga.locator("#phone").fill(phone);
    await expect(ga.getByLabel(/^In charge here/)).toHaveCount(0);
    await ga.locator("#base").selectOption(base);
    if (who === "Biju") await expect(ga.getByText(`Now ${name("Anil")}. Only one person can be.`)).toBeVisible();
    await ga.getByLabel(/^In charge here/).check();
    await ga.getByRole("button", { name: "Add a person" }).dblclick();
    await ga.waitForURL(/\/settings\/people$/);
  };
  await add("Anil", "9847011111");
  await add("Biju", "9847022222");
  const inCharge = async () => (await row(`SELECT p."name" FROM "member_bases" b LEFT JOIN "people" p ON p."id" = b."inChargeId" WHERE b."id" = $1::uuid`, [base]))[0].name;
  expect(await inCharge()).toBe(name("Biju"));
  await page.goto("/settings/people");
  await expect(page.getByRole("link", { name: new RegExp(name("Biju")) })).toContainText("In charge");
  await page.goto(`/calendar/${days[0]}`);
  const who = page.locator(".stay-row").filter({ hasText: name("Biju") });
  await expect(who.locator("a.btn-call")).toHaveAttribute("href", /9847022222/);
  await page.goto("/settings/bases");
  await expect(page.locator(".list-row").filter({ hasText: name("Delhi office") })).toContainText(`In charge: ${name("Biju")}`);

  // The office's own page chooses too; a person's page that is still open does not put the old one back.
  const [biju] = await row(`SELECT "id" FROM "people" WHERE "name" = $1`, [name("Biju")]);
  const old = await ga.context().newPage();
  await old.goto(`/settings/people/${biju.id}`);
  await expect(old.getByLabel(/^In charge here/)).toBeChecked();
  await ga.goto(`/settings/bases/${base}`);
  await ga.getByLabel("In charge here").selectOption({ label: name("Anil") });
  await ga.getByRole("button", { name: "Save" }).click();
  await ga.waitForURL(/\/settings\/bases$/);
  expect(await inCharge()).toBe(name("Anil"));
  await old.getByRole("button", { name: "Save" }).click();
  await expect(old.getByText("Somebody changed this")).toBeVisible();
  expect(await inCharge()).toBe(name("Anil"));
  await old.close();

  // Taking the office off the list leaves its staff without one, not deleted.
  await page.goto(`/settings/bases/${base}`);
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "OK" }).click();
  await page.waitForURL(/\/settings\/bases$/);
  expect(await row(`SELECT count(*)::int AS n FROM "people" WHERE "name" LIKE $1 AND "baseId" IS NULL AND "deletedAt" IS NULL`, [`E2E T21 %${tag}`])).toEqual([{ n: 2 }]);
  errors();
});
