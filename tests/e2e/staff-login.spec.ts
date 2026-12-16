import { expect, test, type Browser, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, envValue, freshIp, strongPassword } from "./helpers";

// A staff member's login: given by the Global Administrator in Settings → Staff, with custom access
// (which days, which trips, what they may mark). Everything else stays closed.

const run = Date.now();
const EXEC = `E2E Staff Exec ${run}`;
const OTHER = `E2E Other Exec ${run}`;
const DRIVER = `E2E Rahim ${run}`;
const LOGIN = `e2e-rahim-${run}`;
const password = strongPassword();
const ist = (offset: number) => new Date(Date.now() + 5.5 * 3600_000 + offset * 86_400_000).toISOString().slice(0, 10);

/** The columns hold UTC without a zone: always pass a UTC text. */
const utc = (day: number, time: string) => new Date(`${ist(day)}T${time}:00+05:30`).toISOString();

let db: pg.Client;
const ids: Record<string, string> = {};

const exec = async (name: string) => (await db.query(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING id`, [name])).rows[0].id as string;
const programme = async (executiveId: string, title: string, day: number, status = "CONFIRMED") =>
  (
    await db.query(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, $5::"ProgrammeStatus", now()) RETURNING id`, [
      executiveId,
      title,
      utc(day, "12:00"),
      utc(day, "13:00"),
      status,
    ])
  ).rows[0].id as string;
const trip = async (executiveId: string, to: string, day: number, driverId: string | null) => {
  const from = utc(day, "11:00");
  const end = utc(day, "11:45");
  const id = (
    await db.query(`INSERT INTO journeys (id, "executiveId", origin, destination, "plannedDeparture", "plannedArrival", notes, "updatedAt") VALUES (gen_random_uuid(), $1, 'Office', $2, $3, $4, 'Private office note', now()) RETURNING id`, [executiveId, to, from, end])
  ).rows[0].id as string;
  await db.query(
    `INSERT INTO journey_segments (id, "journeyId", position, mode, "fromPlace", "toPlace", "departAt", "arriveAt", "driverId", "driverName", "bookingRef", "updatedAt") VALUES (gen_random_uuid(), $1, 1, 'ROAD_OWN_CAR', 'Office', $2, $3, $4, $5, $6, 'BOOK-7781', now())`,
    [id, to, from, end, driverId, driverId ? DRIVER : "Somebody Else"],
  );
  return id;
};

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
  await db.connect();
  ids.exec = await exec(EXEC);
  ids.other = await exec(OTHER);
  const category = await db.query(`SELECT id FROM staff_categories WHERE name = 'Driver'`);
  ids.driver = (await db.query(`INSERT INTO drivers (id, name, "categoryId", "isDriver", "updatedAt") VALUES (gen_random_uuid(), $1, $2, true, now()) RETURNING id`, [DRIVER, category.rows[0].id])).rows[0].id;
  ids.today = await programme(ids.exec, `Today meeting ${run}`, 0);
  ids.draft = await programme(ids.exec, `Draft idea ${run}`, 0, "DRAFT");
  ids.tomorrow = await programme(ids.exec, `Tomorrow meeting ${run}`, 1);
  ids.later = await programme(ids.exec, `Later meeting ${run}`, 4);
  ids.foreign = await programme(ids.other, `Foreign meeting ${run}`, 0);
  ids.ownTrip = await trip(ids.exec, `Kovalam ${run}`, 0, ids.driver);
  ids.otherTrip = await trip(ids.exec, `Kollam ${run}`, 0, null);
  ids.lateTrip = await trip(ids.exec, `Kannur ${run}`, 4, ids.driver);
});

test.afterAll(async () => {
  for (const e of [ids.exec, ids.other].filter(Boolean)) {
    await db.query(`DELETE FROM journeys WHERE "executiveId" = $1`, [e]);
    await db.query(`DELETE FROM programmes WHERE "executiveId" = $1`, [e]);
    await db.query(`DELETE FROM executive_assignments WHERE "executiveId" = $1`, [e]);
    await db.query(`DELETE FROM executives WHERE id = $1`, [e]);
  }
  await db.query(`DELETE FROM drivers WHERE id = $1`, [ids.driver]);
  await db.end();
});

const status = async (page: Page, url: string) => (await page.request.get(url, { maxRedirects: 0 })).status();

async function signIn(browser: Browser, secret = password) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: freshIp() });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email or user name").fill(LOGIN.toUpperCase());
  await page.getByLabel("Password").fill(secret);
  await page.getByRole("button", { name: "Sign in" }).click();
  return page;
}
const greeting = (page: Page) => page.getByRole("heading", { level: 1, name: /Good (morning|afternoon|evening), E2E/ });

test.describe.serial("A driver's login", () => {
  test.use({ storageState: authFile("superadmin"), viewport: { width: 1440, height: 900 } });

  test("the Global Administrator gives it: today only, own trips", async ({ page, browser }) => {
    await page.goto(`/settings/staff/${ids.driver}`);
    await expect(page.getByText("No login. They cannot open the app.")).toBeVisible();
    await page.getByRole("button", { name: "Give a login" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Today only")).toBeChecked();
    await expect(dialog.getByLabel("Their own")).toBeChecked();
    await dialog.getByLabel("User name or email").fill(LOGIN);
    await dialog.getByLabel("First password").fill(password);
    // For whom is required.
    await dialog.getByRole("button", { name: "Give login" }).click();
    await expect(dialog.getByText("Choose at least one executive.").first()).toBeVisible();
    await dialog.getByLabel(EXEC).check();
    await dialog.getByRole("button", { name: "Give login" }).click();
    await expect(page.getByText(`Signs in as ${LOGIN}`)).toBeVisible();

    const phone = await signIn(browser);
    await expect(greeting(phone)).toBeVisible();
    // Today: their trip with its button, the day's programme; no draft, no other trip, no other executive.
    await expect(phone.getByRole("heading", { name: "Your next trip" })).toBeVisible();
    await expect(phone.getByRole("link", { name: new RegExp(`Today meeting ${run}`) })).toBeVisible();
    for (const hidden of ["Draft idea", "Tomorrow meeting", "Later meeting", "Foreign meeting", "Kollam", "Kannur"]) await expect(phone.getByText(`${hidden} ${run}`)).toHaveCount(0);
    // No Schedule in the menu (Today shows the same) and no office pages.
    const bar = phone.getByRole("navigation", { name: "Main" }).filter({ visible: true });
    await expect(bar.getByRole("link")).toHaveText(["Today", "Travel", "Tasks", "More"]);

    // What is outside the range or not theirs does not open.
    for (const url of [`/programmes/${ids.tomorrow}`, `/programmes/${ids.draft}`, `/programmes/${ids.foreign}`, `/travel/${ids.otherTrip}`, `/travel/${ids.lateTrip}`]) {
      await phone.goto(url);
      await expect(phone.getByRole("main").getByText(String(run)), url).toHaveCount(0);
      await expect(phone.getByRole("main").getByText(/not found|could not be found/i).first(), url).toBeVisible();
    }
    // Office pages lead back to Today.
    for (const url of ["/programmes", `/programmes/${ids.today}/brief`, "/finance", "/reports", "/venues", "/invitations", "/travel/pickups", "/travel/fleet", "/settings/staff", "/settings/users", "/settings/profile", "/settings/telegram", "/settings/system"]) {
      await phone.goto(url);
      await expect(phone, url).toHaveURL(/\/\?denied=1$/);
    }
    await expect(phone.getByText("You do not have access to that page.")).toBeVisible();
    expect(await status(phone, "/api/live")).toBe(200);

    // The programme: no buttons (marking programmes is off), no office notes on the trip.
    await phone.goto(`/programmes/${ids.today}`);
    await expect(phone.getByRole("heading", { level: 1, name: `Today meeting ${run}` })).toBeVisible();
    await expect(phone.getByRole("button", { name: "Started" })).toHaveCount(0);
    await phone.goto(`/travel/${ids.ownTrip}`);
    await expect(phone.getByRole("heading", { level: 1, name: new RegExp(`Kovalam ${run}`) })).toBeVisible();
    await expect(phone.getByText("Private office note")).toHaveCount(0);
    await expect(phone.getByText("BOOK-7781")).toHaveCount(0);
    expect(await phone.content()).not.toContain("BOOK-7781");
    await phone.context().close();
  });

  test("marks their own trip: departed, then arrived", async ({ browser }) => {
    // The trip starts just now, whatever the time of day the tests run.
    const minutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
    await db.query(`UPDATE journeys SET "plannedDeparture" = $2, "plannedArrival" = $3 WHERE id = $1`, [ids.ownTrip, minutes(-5), minutes(40)]);
    const phone = await signIn(browser);
    await phone.getByRole("button", { name: "Departed now" }).click();
    await expect(phone.getByText("On the way").first()).toBeVisible();
    await db.query(`UPDATE journeys SET "actualDeparture" = $2 WHERE id = $1`, [ids.ownTrip, minutes(-4)]);
    await phone.reload();
    await phone.getByRole("button", { name: "Arrived now" }).click();
    await expect(phone.getByRole("heading", { name: "Your next trip" })).toHaveCount(0);
    const row = await db.query(`SELECT status, "actualArrival" FROM journeys WHERE id = $1`, [ids.ownTrip]);
    expect(row.rows[0].status).toBe("COMPLETED");
    await phone.context().close();
  });

  test("more access: today and tomorrow, all trips, programmes and phones", async ({ page, browser }) => {
    const phone = await signIn(browser);
    await expect(greeting(phone)).toBeVisible();
    await page.goto(`/settings/staff/${ids.driver}`);
    await page.getByLabel("Today and tomorrow").check();
    await page.getByLabel("All trips").check();
    await page.getByLabel("Mark programmes").check();
    await page.getByRole("button", { name: "Save access" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();

    // At once, without signing in again.
    await phone.goto("/calendar");
    await expect(phone.getByText(`Tomorrow meeting ${run}`)).toBeVisible();
    await expect(phone.getByText(`Later meeting ${run}`)).toHaveCount(0);
    // A date in the address does not open more.
    await phone.goto(`/calendar?date=${ist(4)}&view=day`);
    await expect(phone.getByText(`Later meeting ${run}`)).toHaveCount(0);
    await phone.goto("/travel");
    await expect(phone.getByText(new RegExp(`Kollam ${run}`))).toBeVisible();
    await expect(phone.getByText(new RegExp(`Kannur ${run}`))).toHaveCount(0);
    // Someone else's trip: seen, never marked.
    await phone.goto(`/travel/${ids.otherTrip}`);
    await expect(phone.getByRole("heading", { level: 1, name: new RegExp(`Kollam ${run}`) })).toBeVisible();
    await expect(phone.getByRole("button", { name: "Departed now" })).toHaveCount(0);
    await phone.goto(`/programmes/${ids.today}`);
    await phone.getByRole("button", { name: "Started" }).click();
    await expect(phone.getByText("Ongoing").first()).toBeVisible();

    // All days.
    await page.getByLabel("All days").check();
    await page.getByRole("button", { name: "Save access" }).click();
    await expect(page.getByLabel("All days")).toBeChecked();
    await expect.poll(async () => (await db.query(`SELECT range FROM staff_access a JOIN drivers d ON d."userId" = a."userId" WHERE d.id = $1`, [ids.driver])).rows[0].range).toBe("ALL");
    await phone.goto("/calendar");
    await expect(phone.getByText(`Later meeting ${run}`)).toBeVisible();
    await expect(phone.getByText(`Draft idea ${run}`)).toHaveCount(0);
    await phone.context().close();
  });

  test("works as a PA: full pages for the chosen executive; back to limited takes it away", async ({ page, browser }) => {
    const phone = await signIn(browser);
    await expect(greeting(phone)).toBeVisible();
    await page.goto(`/settings/staff/${ids.driver}`);
    await page.getByLabel("Works as PA").check();
    await page.getByRole("button", { name: "Save access" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    // Signed out everywhere by the change (the cookie cache may keep a page open for up to a minute).
    expect((await db.query(`SELECT count(*)::int AS n FROM session s JOIN drivers d ON d."userId" = s."userId" WHERE d.id = $1`, [ids.driver])).rows[0].n).toBe(0);
    const again = await signIn(browser);
    await expect(greeting(again)).toBeVisible();
    await again.goto("/programmes/new");
    await expect(again).toHaveURL(/\/programmes\/new/);
    await again.goto(`/programmes/${ids.foreign}`);
    await expect(again.getByText(`Foreign meeting ${run}`)).toHaveCount(0);
    // Listed once on the Staff page, and the role is not changed under Users.
    await page.goto("/settings/staff");
    await expect(page.getByRole("link", { name: DRIVER, exact: true })).toHaveCount(1);
    await expect(page.getByRole("listitem").filter({ hasText: DRIVER }).getByText("Works as a PA")).toBeVisible();
    await page.goto(`/settings/users?q=${LOGIN}`);
    await expect(page.getByRole("link", { name: `Edit ${DRIVER}` })).toHaveAttribute("href", `/settings/staff/${ids.driver}`);

    await page.goto(`/settings/staff/${ids.driver}`);
    await page.getByLabel("Limited").check();
    await page.getByRole("button", { name: "Save access" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    expect((await db.query(`SELECT count(*)::int AS n FROM executive_assignments a JOIN drivers d ON d."userId" = a."userId" WHERE d.id = $1`, [ids.driver])).rows[0].n).toBe(0);
    // The old window has the new, smaller access at once, signed out or not yet.
    await again.goto("/programmes/new");
    await expect(again).toHaveURL(/\/login|denied=1/);
    await phone.context().close();
    await again.context().close();
  });

  test("no longer works here: the login stops, and comes back when they return", async ({ page, browser }) => {
    const phone = await signIn(browser);
    await expect(greeting(phone)).toBeVisible();
    const active = async (on: boolean) => {
      await page.goto(`/settings/staff/${ids.driver}`);
      await page.getByRole("checkbox", { name: /^Active/ }).setChecked(on);
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page).toHaveURL(/\/settings\/staff$/);
    };
    await active(false);
    await phone.goto("/");
    await expect(phone).toHaveURL(/\/login/);
    const refused = await signIn(browser);
    await expect(refused.getByRole("alert").first()).toBeVisible();
    await active(true);
    const back = await signIn(browser);
    await expect(greeting(back)).toBeVisible();
    for (const p of [phone, refused, back]) await p.context().close();
  });
});

test.describe("The Lead PA", () => {
  test.use({ storageState: authFile("admin"), viewport: { width: 390, height: 844 } });
  test("sees that there is a login but cannot give or change one", async ({ page }) => {
    await page.goto(`/settings/staff/${ids.driver}`);
    await expect(page.getByRole("heading", { level: 1, name: DRIVER })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save access" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Give a login" })).toHaveCount(0);
  });
});
