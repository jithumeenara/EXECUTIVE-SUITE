import { expect, request as pwRequest, test, type Page, type Request } from "@playwright/test";
import { actionIds, noConsoleErrors, query, signedInPage } from "./helpers";

// Update 13, parts 2 to 4: a private night, deleting funds, officers and places, a new stage from a
// work's own page (DECISIONS 128 to 130).

const tag = Math.random().toString(36).slice(2, 8);
const name = (x: string) => `E2E T40 ${x} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const ist = (n = 0) => new Date(Date.now() + 330 * 60_000 + n * 86_400_000).toISOString().slice(0, 10);
const fy = () => { const [y, m] = ist().split("-").map(Number); return m >= 4 ? y : y - 1; };
const NIGHT = ist(393);
const NEXT = ist(394);
const one = async (sql: string, p: unknown[] = []) => String(Object.values((await row(sql, p))[0])[0]);
const ok = (page: Page) => page.getByRole("alertdialog").getByRole("button", { name: "OK", exact: true });

const fund = (n: string) => one(`INSERT INTO "funds" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [name(n)]);
const category = (f: string, n: string) => one(`INSERT INTO "fund_categories" ("id","fundId","name","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, now()) RETURNING "id"`, [f, name(n)]);
const officer = (n: string) => one(`INSERT INTO "officers" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [name(n)]);
const work = (c: string, n: string) => one(`INSERT INTO "works" ("id","categoryId","name","fy","since","sanctioned","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, $3, $4::date, 100000, now()) RETURNING "id"`, [c, name(n), fy(), ist()]);

test.use({ actionTimeout: 20_000 });
test.afterAll(async () => {
  await row(`DELETE FROM "night_stays" WHERE "night" = $1::date`, [NIGHT]);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T40 %'`);
  const mine = `SELECT "id" FROM "works" WHERE "name" LIKE 'E2E T40 %'`;
  await row(`DELETE FROM "work_stage_plans" WHERE "workId" IN (${mine})`);
  await row(`DELETE FROM "work_moves" WHERE "workId" IN (${mine})`);
  await row(`DELETE FROM "works" WHERE "name" LIKE 'E2E T40 %'`);
  await row(`DELETE FROM "fund_category_stages" WHERE "stageId" IN (SELECT "id" FROM "work_stages" WHERE "name" LIKE 'E2E T40 %')`);
  await row(`DELETE FROM "work_stages" WHERE "name" LIKE 'E2E T40 %'`);
  await row(`DELETE FROM "fund_categories" WHERE "name" LIKE 'E2E T40 %'`);
  await row(`DELETE FROM "funds" WHERE "name" LIKE 'E2E T40 %'`);
  await row(`DELETE FROM "officers" WHERE "name" LIKE 'E2E T40 %'`);
});

test("a private night: no place is asked or kept, and the next day does not say where it starts", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const HOTEL = name("hotel");
  const stay = () => page.locator(".stay-row", { hasText: "Stay for the night" });
  await page.goto(`/calendar/${NIGHT}`);
  await stay().getByRole("button", { name: /^Change/ }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByText("Another place", { exact: true }).click();
  await sheet.locator("#stay-place").fill(HOTEL);
  await sheet.locator("#stay-note").fill("Booking 77");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(stay()).toContainText(HOTEL);

  await stay().getByRole("button", { name: /^Change/ }).click();
  await sheet.getByText("Private", { exact: true }).click();
  await expect(sheet.locator("#stay-place")).toHaveCount(0);
  await expect(sheet.locator("#stay-note")).toHaveCount(0);
  await sheet.getByRole("button", { name: "Save", exact: true }).dblclick();
  await expect(stay()).toContainText("Private");
  expect(await row(`SELECT "kind", "placeId", "baseId", "note" FROM "night_stays" WHERE "night" = $1::date`, [NIGHT])).toEqual([{ kind: "private", placeId: null, baseId: null, note: null }]);
  // The hotel typed before is nowhere any more.
  expect(await row(`SELECT 1 FROM "places" WHERE "name" = $1`, [HOTEL])).toEqual([]);
  expect(JSON.stringify(await row(`SELECT "summary", "before", "after" FROM "audit_logs" WHERE "entityType" = 'stay' AND "entityId" = $1`, [NIGHT]))).not.toContain(HOTEL);

  await row(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt","updatedById") VALUES (gen_random_uuid(), $1, 9.05, 76.55, now(), (SELECT "id" FROM "user" LIMIT 1))`, [name("hall")]);
  const p = await one(`INSERT INTO "programmes" ("id","title","kind","status","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, 'official', 'planned', '${NEXT} 05:00', '${NEXT} 06:00', (SELECT "id" FROM "places" WHERE "name" = $2), now()) RETURNING "id"`, [name("morning"), name("hall")]);
  await page.goto(`/calendar/${NEXT}`);
  const start = page.locator(".stay-row", { hasText: "The day starts from" });
  await expect(start).toContainText("Private");
  await expect(start).toContainText("Where the day starts is not known.");
  expect((await page.locator(".tl-way").allInnerTexts()).join()).not.toMatch(/km|Leave|From/);
  await page.goto(`/programmes/${p}?tab=travel`);
  await expect(page.locator(".trip-card").first()).toBeVisible();
  await expect(page.locator(".trip-card").first()).toContainText("Travel time not known");
  clean();
});

test("funds and officers: one never used is gone, one used keeps its name on the old records", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const [empty, used] = [await fund("empty"), await fund("used")];
  await category(empty, "of the empty one");
  const w = await work(await category(used, "roads"), "bridge");
  const [free, busy] = [await officer("free"), await officer("busy")];
  const stage = await one(`SELECT "id" FROM "work_stages" WHERE "active" ORDER BY "position" LIMIT 1`);
  await row(`INSERT INTO "work_moves" ("id","workId","stageId","officerId","onDay","byName") VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3::uuid, $4::date, 'Test')`, [w, stage, busy, ist()]);

  await page.goto(`/settings/officers/${busy}`);
  await page.locator("#phone").fill("9800000040");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL(/\/settings\/officers$/);
  expect(await one(`SELECT "phoneSealed" IS NOT NULL FROM "officers" WHERE "id" = $1::uuid`, [busy])).toBe("true");

  // Cancel does nothing.
  await page.goto(`/settings/funds/${empty}`);
  await page.getByRole("button", { name: "Delete the fund" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("No work uses it");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  expect(await row(`SELECT 1 FROM "funds" WHERE "id" = $1::uuid`, [empty])).toHaveLength(1);
  await page.getByRole("button", { name: "Delete the fund" }).click();
  await ok(page).dblclick();
  await page.waitForURL(/\/settings\/funds$/);
  expect(await row(`SELECT 1 FROM "funds" WHERE "id" = $1::uuid`, [empty])).toEqual([]);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "action" = 'fund.remove' AND "entityId" = $1`, [empty])).toHaveLength(1);

  await page.goto(`/settings/funds/${used}`);
  // An old page is refused.
  const old = await page.context().newPage();
  await old.goto(`/settings/funds/${used}`);
  await row(`UPDATE "funds" SET "version" = "version" + 1 WHERE "id" = $1::uuid`, [used]);
  await old.getByRole("button", { name: "Delete the fund" }).click();
  await ok(old).click();
  await expect(old.getByRole("alertdialog").getByRole("alert")).toBeVisible();
  await old.close();
  await page.reload();
  await page.getByRole("button", { name: "Delete the fund" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Its works (1)");
  const [req] = await Promise.all([page.waitForRequest((r: Request) => r.method() === "POST" && !!r.headers()["next-action"]), ok(page).click()]);
  await page.waitForURL(/\/settings\/funds$/);
  // Only the page: Next's hidden line for screen readers may still hold the last heading.
  await expect(page.locator("main").getByText(name("used")).filter({ visible: true })).toHaveCount(0);
  await expect(page.locator("main").getByText(name("empty")).filter({ visible: true })).toHaveCount(0);
  expect(await row(`SELECT "active", "removedAt" IS NOT NULL AS "off" FROM "funds" WHERE "id" = $1::uuid`, [used])).toEqual([{ active: false, off: true }]);
  await page.goto(`/fund/work/${w}`);
  await expect(page.getByRole("heading", { name: name("bridge") })).toBeVisible();
  await page.goto(`/settings/funds/${used}`);
  await expect(page.getByRole("button", { name: "Delete the fund" })).toHaveCount(0);
  // Its name is free again.
  await fund("used");

  await page.goto(`/settings/officers/${free}`);
  await page.getByRole("button", { name: "Delete the officer" }).click();
  await ok(page).click();
  await page.waitForURL(/\/settings\/officers$/);
  expect(await row(`SELECT 1 FROM "officers" WHERE "id" = $1::uuid`, [free])).toEqual([]);

  // Without a login, with something that is no id, and on what is gone: nothing happens.
  const body = req.postDataBuffer()!.toString("latin1");
  const root = /name="0"\r\n\r\n([\s\S]*?)\r\n--/.exec(body)![1];
  const prefix = /name="([^"]*)version"/.exec(body)![1];
  await page.goto("/map?v=list");
  await page.goto(`/settings/officers/${busy}`);
  const ids = actionIds(process.env.NEXT_DIST_DIR ?? ".next-e2e");
  const visitor = await pwRequest.newContext({ baseURL });
  const post = async (ctx: typeof visitor, action: string, fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(prefix + k, v);
    f.append("0", root);
    expect(ids.has(action), action).toBe(true);
    const r = await ctx.post("/settings/officers", { headers: { "next-action": ids.get(action)!, origin: baseURL!, accept: "text/x-component" }, multipart: f, maxRedirects: 0 });
    expect(r.status(), action).toBeLessThan(500);
    return r.text();
  };
  const mine = page.context().request;
  for (const [a, f] of [["deleteOfficer", { id: busy, version: "2" }], ["deleteFund", { id: used, version: "1" }], ["deletePlace", { rows: "[]" }]] as const) expect(await post(visitor, a, f), a).not.toMatch(/"ok":true/);
  for (const [a, f] of [["deleteOfficer", { id: "1' OR '1'='1", version: "1" }], ["deleteFund", { id: "x", version: "1" }], ["deletePlace", { rows: "{" }], ["deletePlace", { rows: "[]" }]] as const) expect(await post(mine, a, f), a).toMatch(/"ok":false,"say":"invalid"/);
  // A switched-off fund that was deleted cannot be switched on again.
  expect(await post(mine, "toggleFund", { id: used, on: "1" })).toMatch(/"say":"gone"/);
  expect(await row(`SELECT 1 FROM "officers" WHERE "id" = $1::uuid AND "removedAt" IS NULL`, [busy])).toHaveLength(1);

  await page.getByRole("button", { name: "Delete the officer" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Old file moves keep the name");
  await ok(page).click();
  await page.waitForURL(/\/settings\/officers$/);
  await expect(page.locator("main").getByText(name("busy")).filter({ visible: true })).toHaveCount(0);
  expect(await row(`SELECT "active", "phoneSealed", "removedAt" IS NOT NULL AS "off" FROM "officers" WHERE "id" = $1::uuid`, [busy])).toEqual([{ active: false, phoneSealed: null, off: true }]);
  await page.goto(`/fund/work/${w}`);
  await expect(page.locator(".work-page")).toContainText(name("busy"));
  clean();
});

test("a place goes off the list; its programme keeps the name, and the name typed again is a new place", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await signedInPage(browser, "one");
  const PLACE = name("temple");
  const place = await one(`INSERT INTO "places" ("id","name","updatedAt","updatedById") VALUES (gen_random_uuid(), $1, now(), (SELECT "id" FROM "user" LIMIT 1)) RETURNING "id"`, [PLACE]);
  const p = await one(`INSERT INTO "programmes" ("id","title","kind","status","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, 'official', 'planned', '${ist(99)} 05:00', '${ist(99)} 06:00', $2::uuid, now()) RETURNING "id"`, [name("festival"), place]);
  await page.goto("/map?v=list");
  await page.locator('input[type="search"]').fill(PLACE);
  await page.locator(".place-row", { hasText: PLACE }).getByRole("button").last().click();
  await page.getByRole("button", { name: "Delete the place" }).click();
  await ok(page).click();
  await expect(page.locator(".place-row", { hasText: PLACE })).toHaveCount(0);
  expect(await row(`SELECT "removedAt" IS NOT NULL AS "off" FROM "places" WHERE "id" = $1::uuid`, [place])).toEqual([{ off: true }]);
  await page.goto(`/programmes/${p}`);
  await expect(page.getByText(PLACE).filter({ visible: true }).first()).toBeVisible();

  await page.goto("/programmes/new");
  await page.locator("#title").fill(name("again"));
  await page.locator("#date").fill(ist(100));
  await page.locator("#start").fill("10:00");
  await page.locator("#place").fill(PLACE);
  await page.locator("form.form button.btn-pri").click();
  await expect.poll(async () => (await row(`SELECT "placeId" FROM "programmes" WHERE "title" = $1`, [name("again")])).length).toBe(1);
  expect(await one(`SELECT "placeId" FROM "programmes" WHERE "title" = $1`, [name("again")])).not.toBe(place);
});

test("a new stage from a work's page: in its place, for this work or for all", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const f = await fund("stages");
  const [plain, own] = [await category(f, "plain"), await category(f, "own list")];
  const usual = await row(`SELECT "id", "name", "mark" FROM "work_stages" WHERE "active" AND "usual" ORDER BY "position", "name"`);
  expect(usual.length).toBeGreaterThan(3);
  for (const [i, s] of usual.entries()) await row(`INSERT INTO "fund_category_stages" ("categoryId","stageId","position") VALUES ($1::uuid, $2::uuid, $3)`, [own, s.id, i]);
  const [a, b] = [await work(plain, "road"), await work(plain, "well")];
  const c = await work(own, "school");
  const listOf = async (w: string) => {
    await page.goto(`/fund/work/${w}`);
    return page.locator(".work-tl .work-plan b").allTextContents();
  };
  const was = await listOf(a);
  const add = async (n: string, before: string, scope: string) => {
    await page.getByRole("button", { name: "Add a stage" }).click();
    const sheet = page.locator("dialog[open]");
    await sheet.locator("#plan-stage").selectOption("new");
    await sheet.locator("#newStage").fill(n);
    await sheet.locator("#before").selectOption({ label: before });
    await sheet.getByText(scope, { exact: true }).click();
    await sheet.getByRole("button", { name: "Save", exact: true }).dblclick();
    return sheet;
  };

  await add(name("site visit"), `Before: ${was[1]}`, "This work only");
  await expect(page.locator(".work-tl")).toContainText(name("site visit"));
  expect(await listOf(a)).toEqual([was[0], name("site visit"), ...was.slice(1)]);
  expect(await listOf(b)).toEqual(was);
  expect(await listOf(c)).toEqual(was);

  // The same name again is refused, and nothing is left of it.
  await listOf(b);
  const n = await one(`SELECT count(*) FROM "work_stages"`);
  const sheet = await add(name("site visit"), "At the end", "All works");
  await expect(sheet.getByRole("alert")).toContainText("already there");
  expect(await one(`SELECT count(*) FROM "work_stages"`)).toBe(n);

  await listOf(b);
  await add(name("audit"), `Before: ${was[2]}`, "All works");
  await expect(page.locator(".work-tl")).toContainText(name("audit"));
  const now = [...was.slice(0, 2), name("audit"), ...was.slice(2)];
  expect(await listOf(b)).toEqual(now);
  expect(await listOf(c)).toEqual(now);
  expect(await listOf(a)).toEqual([was[0], name("site visit"), was[1], name("audit"), ...was.slice(2)]);
  clean();
});
