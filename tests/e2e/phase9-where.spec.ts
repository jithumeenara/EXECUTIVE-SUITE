import { expect, test, type Page } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// Phase 9 (REBUILD.md 9): the Kerala / Delhi picture on every page, one tap corrects it, Delhi days
// in the calendar (programmes since 26 Dec 2026, DECISIONS 70), and nothing about Delhi for a member of the assembly. The member's post is
// changed in the test database only, and put back at the end.

const tag = Math.random().toString(36).slice(2, 8);
let post = "";
const setPost = (p: string) => query(`UPDATE "member" SET "post" = $1 WHERE "id" = 1`, [p]);
const marks = async () => Number((await query<{ n: string }>(`SELECT count(*) AS n FROM "where_marks"`))[0].n);
const icon = (page: Page) => page.locator("button.where-now");
const ist = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + offset * 86_400_000));

/** A programme written straight into the test database, already attended a moment ago. */
async function attended(title: string, kind: string, lat: number, lng: number, day = 0, status = "attended") {
  const place = (await query<{ id: string }>(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING "id"`, [`${title} place`, lat, lng]))[0].id;
  await query(
    `INSERT INTO "programmes" ("id","title","kind","status","statusAt","startsAt","endsAt","placeId","updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3::text, CASE WHEN $3::text = 'attended' THEN (now() AT TIME ZONE 'UTC') END, (now() AT TIME ZONE 'UTC') - interval '1 minute' + $4::int * interval '1 day', (now() AT TIME ZONE 'UTC') + interval '1 hour' + $4::int * interval '1 day', $5::uuid, now())`,
    [title, kind, status, day, place],
  );
}

/** On today's schedule, late in the evening. */
async function tonight(title: string, lat: number, lng: number, kind = "official") {
  const place = (await query<{ id: string }>(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING "id"`, [`${title} hall`, lat, lng]))[0].id;
  await query(
    `INSERT INTO "programmes" ("id","title","kind","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3::timestamptz AT TIME ZONE 'UTC', $4::timestamptz AT TIME ZONE 'UTC', $5::uuid, now())`,
    [title, kind, `${ist(0)}T23:00:00+05:30`, `${ist(0)}T23:58:00+05:30`, place],
  );
}
const sittings = async (from: string, to: string) => (await query<{ d: string }>(`SELECT (("startsAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')::date::text AS d FROM "programmes" WHERE "kind" = 'parliament' AND (("startsAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date ORDER BY 1`, [from, to])).map((r) => r.d);
let made: [string, string] | null = null;

test.beforeAll(async () => {
  post = (await query<{ post: string }>(`SELECT "post" FROM "member" WHERE "id" = 1`))[0].post;
  await setPost("LS");
});
test.afterAll(async () => {
  await setPost(post);
  await query(`DELETE FROM "programmes" WHERE "title" LIKE $1`, [`E2E Where ${tag}%`]);
  if (made) await query(`DELETE FROM "programmes" WHERE "kind" = 'parliament' AND "startsAt" BETWEEN $1::date - 1 AND $2::date + 1`, made);
});

test("the picture is on every page after sign-in; one tap corrects it, once", async ({ browser }) => {
  test.setTimeout(300_000);
  const out = await browser.newPage();
  await out.goto("/login");
  await expect(out.locator(".where-now")).toHaveCount(0);
  await out.close();

  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  for (const path of ["/", "/calendar", `/calendar/${ist(0)}`, "/programmes", "/fund", "/more", "/profile", "/settings", "/programmes/new"]) {
    await page.goto(path);
    await expect(icon(page), path).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
  }

  await page.goto("/more");
  await icon(page).click();
  const before = await marks();
  // Not on today's schedule: a message says so, and nothing is marked (owner, 26 Dec 2026).
  const no = page.getByRole("alertdialog", { name: "Not on today's schedule" });
  for (const x of ["Parliament", "Delhi"]) {
    await page.getByRole("button", { name: x, exact: true }).click();
    await expect(no).toBeVisible();
    await no.getByRole("button", { name: "OK" }).click();
    await expect(no).toBeHidden();
  }
  await page.getByLabel("Another state").selectOption("TN");
  await page.getByRole("button", { name: "Set", exact: true }).click();
  await expect(no.getByRole("link", { name: "Add to the schedule" })).toHaveAttribute("href", "/programmes/new");
  await no.getByRole("button", { name: "OK" }).click();
  expect(await marks()).toBe(before);
  await tonight(`E2E Where ${tag} sitting`, 28.6172, 77.2082, "parliament");
  await tonight(`E2E Where ${tag} Chennai`, 13.0827, 80.2707);
  await page.getByRole("button", { name: "Parliament", exact: true }).dblclick();
  await expect(page.getByRole("heading", { name: "Now in Parliament" })).toBeVisible();
  expect(await marks()).toBe(before + 1);
  await page.getByRole("button", { name: "Delhi", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Now in Delhi" })).toBeVisible();
  await page.getByLabel("Another state").selectOption("TN");
  await page.getByRole("button", { name: "Set", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Now in Tamil Nadu" })).toBeVisible();
  await page.getByRole("button", { name: "Kerala", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Now in Kerala" })).toBeVisible();
  expect(await query(`SELECT 1 FROM "audit_logs" WHERE "action" = 'where.say' AND "summary" = 'Now in Parliament' LIMIT 1`)).toHaveLength(1);
  clean();
});

test("worked out from what was attended; a private programme is never used; works close by", async ({ browser }) => {
  test.setTimeout(300_000);
  const work = (await query<{ id: string; name: string; latitude: number | null; longitude: number | null }>(
    `SELECT w."id", w."name", w."latitude", w."longitude" FROM "works" w JOIN "fund_categories" c ON c."id" = w."categoryId" JOIN "funds" f ON f."id" = c."fundId"
     WHERE w."removedAt" IS NULL AND f."active" AND NOT EXISTS (SELECT 1 FROM "work_moves" m JOIN "work_stages" s ON s."id" = m."stageId" WHERE m."workId" = w."id" AND s."mark" IN ('finished','billPassed')) ORDER BY w."createdAt" DESC LIMIT 1`,
  ))[0];
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  try {
    // 28.6172, 77.2082 = the Parliament building.
    await attended(`E2E Where ${tag} session`, "official", 28.6172, 77.2082);
    await page.goto("/");
    await expect(page.locator(".where-now.wn-parliament")).toHaveCount(1);

    await query(`UPDATE "works" SET "latitude" = 8.9, "longitude" = 76.62 WHERE "id" = $1::uuid`, [work.id]);
    await attended(`E2E Where ${tag} Kollam`, "official", 8.8932, 76.6141);
    await page.goto("/");
    await expect(page.locator(".where-now.wn-kerala")).toHaveCount(1);
    await icon(page).click();
    await expect(page.locator(".wn-sheet")).toContainText(`E2E Where ${tag} Kollam place`);
    await expect(page.locator(".wn-sheet .list-row").filter({ hasText: work.name })).toHaveAttribute("href", `/fund/work/${work.id}`);

    // The newest one is private: neither its state nor its place is told.
    await attended(`E2E Where ${tag} secret`, "private", 13.0827, 80.2707);
    await page.goto("/");
    await expect(page.locator(".where-now.wn-kerala")).toHaveCount(1);
    await icon(page).click();
    await expect(page.locator(".wn-sheet")).not.toContainText("secret");
  } finally {
    await query(`UPDATE "works" SET "latitude" = $2, "longitude" = $3 WHERE "id" = $1::uuid`, [work.id, work.latitude, work.longitude]);
  }
  clean();
});

test("Parliament days: from a programme's place, by hand for several days, taken away again", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  let n = 200 + Math.floor(Math.random() * 100);
  // Six free days in one month.
  while (Number(ist(n).slice(8)) > 22 || (await query(`SELECT 1 FROM "programmes" WHERE "startsAt" BETWEEN $1::date - 1 AND $2::date + 1`, [ist(n), ist(n + 5)])).length || (await query(`SELECT 1 FROM "delhi_days" WHERE "day" BETWEEN $1::date AND $2::date`, [ist(n), ist(n + 5)])).length) n++;
  made = [ist(n), ist(n + 5)];
  const cell = (k: string) => page.locator(`.cal-cell[href="/calendar/${k}"]`);
  await page.goto(`/calendar/${ist(n)}`);
  await page.getByRole("button", { name: "Add Parliament to the schedule" }).click();
  await page.getByLabel("Leave out Saturdays and Sundays").uncheck();
  await page.getByLabel("Until").fill(ist(n + 90));
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator(".form-answer.is-error")).toContainText("at most 62");
  const said = page.getByRole("alertdialog").getByRole("button", { name: "OK" });
  if (await said.isVisible()) await said.click();
  await page.getByLabel("Until").fill(ist(n + 2));
  await page.getByRole("button", { name: "Add", exact: true }).dblclick();
  await expect(page.locator(".day-where")).toContainText("Parliament");
  await expect(page.getByRole("button", { name: "Add Parliament to the schedule" })).toHaveCount(0);
  expect(await sittings(ist(n), ist(n + 5))).toEqual([ist(n), ist(n + 1), ist(n + 2)]);
  // Days that have it already are left as they are.
  await page.goto(`/calendar/${ist(n + 4)}`);
  await page.getByRole("button", { name: "Add Parliament to the schedule" }).click();
  await page.getByLabel("Leave out Saturdays and Sundays").uncheck();
  await page.getByRole("textbox", { name: "From day" }).fill(ist(n + 1));
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect.poll(async () => (await sittings(ist(n), ist(n + 5))).length).toBe(5);
  await query(`DELETE FROM "programmes" WHERE "kind" = 'parliament' AND "startsAt" BETWEEN $1::date AND $2::date + 1`, [ist(n + 3), ist(n + 4)]);
  expect(await sittings(ist(n), ist(n + 5))).toEqual([ist(n), ist(n + 1), ist(n + 2)]);
  // A day marked by hand before Parliament came on the schedule still counts until it is taken away.
  await query(`INSERT INTO "delhi_days" ("day") VALUES ($1::date)`, [ist(n + 5)]);
  await attended(`E2E Where ${tag} Delhi meeting`, "official", 28.63, 77.22, n + 3, "planned");
  await page.goto(`/calendar?m=${ist(n).slice(0, 7)}`);
  for (const i of [0, 1, 2]) await expect(cell(ist(n + i)).locator(".cal-delhi")).toHaveCount(1);
  await expect(cell(ist(n))).toHaveAttribute("aria-label", /Parliament/);
  // Only a programme in Delhi: the state's own picture, and nothing to take away by hand.
  await expect(cell(ist(n + 3)).locator("[data-state=DL]")).toHaveCount(1);
  await expect(cell(ist(n + 3))).toHaveAttribute("aria-label", /Delhi/);
  await page.goto(`/calendar/${ist(n + 3)}`);
  await expect(page.locator(".day-where")).toContainText("Delhi");
  await expect(page.locator(".delhi-day")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Take the Parliament day away" })).toHaveCount(0);
  await page.goto(`/calendar/${ist(n + 5)}`);
  await expect(page.locator(".delhi-day")).toContainText("Parliament day");
  await page.getByRole("button", { name: "Take the Parliament day away" }).click();
  // Decision 44: taking something away asks in a popup first.
  await page.getByRole("alertdialog", { name: "Remove this?" }).getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("button", { name: "Add Parliament to the schedule" })).toBeVisible();
  // From "not on the schedule": the sheet for the sittings is open at once, and Parliament is no type of its own.
  await page.goto("/programmes/new?kind=parliament");
  await expect(page.getByRole("dialog", { name: "Add Parliament to the schedule" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Type" })).not.toContainText("Parliament");
  clean();
});

test("a member of the assembly: nothing about Delhi, and the server refuses it", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const day = ist(150);
  await tonight(`E2E Where ${tag} evening`, 28.6172, 77.2082);
  // Forms opened while the member sat in Parliament, sent afterwards.
  await page.goto(`/calendar/${day}`);
  await icon(page).click();
  await page.getByRole("button", { name: "Delhi", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Now in Delhi" })).toBeVisible();
  const before = await marks();
  const old = await page.context().newPage();
  await old.goto(`/calendar/${day}`);
  await old.getByRole("button", { name: "Add Parliament to the schedule" }).click();
  await setPost("MLA");
  try {
    await page.getByRole("button", { name: "Parliament", exact: true }).click();
    await expect(page.locator(".wn-sheet .form-answer.is-error")).toBeVisible();
    await old.getByRole("button", { name: "Add", exact: true }).click();
    await expect(old.locator(".form-answer.is-error")).toBeVisible();
    expect(await marks()).toBe(before);
    expect(await sittings(day, day)).toHaveLength(0);
    // Nor is it a type to choose.
    await old.goto("/programmes/new?kind=parliament");
    await expect(old.locator("#title")).toHaveValue("");
    expect(await old.locator("form:visible").first().ariaSnapshot()).not.toMatch(/Parliament/);

    for (const path of [`/calendar/${day}`, `/calendar?m=${day.slice(0, 7)}`]) {
      await page.goto(path);
      await icon(page).click();
      await expect(page.getByRole("heading", { name: "Now outside Kerala" })).toBeVisible();
      // Everything seen or read out (the word list inside the page's scripts is not).
      expect(await page.locator("body").ariaSnapshot(), path).not.toMatch(/Delhi|Parliament/);
    }
    await page.getByRole("button", { name: "Kerala", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Now in Kerala" })).toBeVisible();

    // A place whose state is not certain, but whose name says Delhi.
    await attended(`E2E Where ${tag} Kerala House Delhi`, "official", 0, 0);
    await query(`UPDATE "places" SET "latitude" = NULL, "longitude" = NULL WHERE "name" LIKE $1`, [`E2E Where ${tag} Kerala House%`]);
    await page.goto("/more");
    await icon(page).click();
    await expect(page.locator(".wn-sheet")).toBeVisible();
    expect(await page.locator("body").ariaSnapshot()).not.toMatch(/Delhi|Parliament/);
  } finally {
    await setPost("LS");
  }
});
