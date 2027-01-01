import { randomInt } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage, putBot } from "./helpers";
import { clearSent, sent, work } from "./telegram";

// The owner's wishes of 26 Dec 2026 (DECISIONS 74-77): how a promise ends, the sittings of the member's
// house with their times, no messages to the member meanwhile, and the green mark on today's line.
// Telegram is played: no real chat is ever written to. The member's post is put back at the end.

const tag = Math.random().toString(36).slice(2, 8);
const name = (x: string) => `E2E T26 ${x} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[] = []) => String((await row(sql, p))[0].id);
// Always ahead and less than a year away: the app takes no session further off than that.
const NOW = new Date().toISOString();
const YEAR = Number(NOW.slice(0, 4));
const month = NOW.slice(5, 7) === "09" ? `${YEAR}-11` : `${NOW.slice(5, 7) < "09" ? YEAR : YEAR + 1}-09`;
const day = (d: number) => `${month}-${String(d).padStart(2, "0")}`;
const TOKEN = `123456789:${"A".repeat(35)}`;
const PA = randomInt(1_000_000, 9_000_000) * 1000 + 1;
const MEMBER = PA + 1;
const SITTINGS = `SELECT "id", "kind", "title", "quiet", to_char("startsAt" + interval '330 minutes', 'YYYY-MM-DD HH24:MI') AS "from", to_char("endsAt" + interval '330 minutes', 'HH24:MI') AS "until" FROM "programmes" WHERE "kind" IN ('parliament', 'assembly') AND "startsAt" BETWEEN $1::date - 1 AND $2::date + 1 ORDER BY "startsAt"`;
const sittings = () => row(SITTINGS, [day(1), day(30)]);
let post = "";
let labels: Record<string, unknown>[] = [];

test.use({ actionTimeout: 20_000 });
/** Programmes other tests left on those days are told first. */
const anyway = async (page: Page, there: () => Promise<boolean>) => {
  const b = page.getByRole("button", { name: "Add anyway" });
  await expect(async () => expect((await there()) || (await b.isVisible())).toBe(true)).toPass();
  if (await b.isVisible()) await b.click();
};
const clean = async () => {
  await row(`DELETE FROM "todos" WHERE "text" LIKE 'E2E T26 %'`);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T26 %'`);
  await row(`DELETE FROM "programmes" WHERE "kind" IN ('parliament', 'assembly') AND "startsAt" BETWEEN $1::date - 1 AND $2::date + 1`, [day(1), day(30)]);
};
test.beforeAll(async () => {
  await clean();
  post = String((await row(`SELECT "post" FROM "member" WHERE "id" = 1`))[0].post);
  labels = await row(`SELECT "id", "alertLabel" FROM "user"`);
});
test.afterAll(async () => {
  await row(`UPDATE "member" SET "post" = $1 WHERE "id" = 1`, [post]);
  for (const u of labels) await row(`UPDATE "user" SET "alertLabel" = $2 WHERE "id" = $1`, [u.id, u.alertLabel]);
  await row(`DELETE FROM "telegram_links" WHERE "chatId" = ANY($1)`, [[String(PA), String(MEMBER)]]);
  await clean();
});

async function promise(x: string) {
  const p = await id(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, now() - interval '3 days', now() - interval '3 days' + interval '1 hour', now()) RETURNING "id"`, [name(`meeting ${x}`)]);
  return { p, t: await id(`INSERT INTO "todos" ("id","text","programmeId","updatedAt") VALUES (gen_random_uuid(), $1, $2::uuid, now()) RETURNING "id"`, [name(x), p]) };
}
const ended = async (t: string) => (await row(`SELECT "outcome", "outcomeNote", "doneAt" IS NOT NULL AS "done" FROM "todos" WHERE "id" = $1::uuid`, [t]))[0];

test("a promise becomes a work, is kept when the work is finished, and opens again when it moves back", async ({ browser }) => {
  test.setTimeout(300_000);
  const stages = await row(`SELECT "id", "mark" FROM "work_stages" WHERE "active" ORDER BY "position"`);
  const finished = stages.find((s) => s.mark === "finished");
  const early = stages.find((s) => !s.mark);
  test.skip(!finished || !early, "the stages come from phase6-settings");
  const a = await promise("road");
  const fund = await id(`INSERT INTO "funds" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [name("fund")]);
  await row(`INSERT INTO "fund_categories" ("id","fundId","name","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, now())`, [fund, name("cat")]);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.goto(`/programmes/${a.p}?tab=promises`);
  const box = page.locator(".promise:visible").filter({ hasText: name("road") });
  await expect(box.getByRole("button", { name: "Done without a work" })).toBeVisible();
  await box.getByRole("link", { name: "Make it a work" }).click();
  await page.waitForURL(/\/fund\/work\/new\?/);
  await expect(page.getByLabel("Name of the work")).toHaveValue(name("road"));
  const pick = page.locator("#categoryId, select[name=categoryId]").first();
  if (await pick.isVisible()) await pick.selectOption({ label: await pick.locator("option").filter({ hasText: name("cat") }).first().innerText() });
  await page.getByLabel("Amount (₹)").fill("1,00,000");
  await page.getByRole("button", { name: "Add", exact: true }).dblclick();
  await page.waitForURL(/\/fund\/work\/[0-9a-f-]{36}$/);
  const works = await row(`SELECT "workId" FROM "todos" WHERE "id" = $1::uuid`, [a.t]);
  const w = String(works[0].workId);
  expect(w).toMatch(/^[0-9a-f-]{36}$/);
  // The promise shows the work, and there is nothing to close by hand.
  await page.goto(`/programmes/${a.p}?tab=promises`);
  await expect(page.locator(`a[href="/fund/work/${w}"]:visible`)).toBeVisible();
  await expect(box.getByRole("button", { name: "Done without a work" })).toHaveCount(0);

  const move = async (stage: unknown) => {
    await page.goto(`/fund/work/${w}`);
    await page.getByRole("button", { name: "File moved" }).click();
    const sheet = page.locator("dialog.sheet[open]");
    await sheet.locator("#stageId").selectOption(String(stage));
    await sheet.getByRole("button", { name: "Save", exact: true }).dblclick();
  };
  await move(finished!.id);
  await expect.poll(() => ended(a.t)).toEqual({ outcome: "work", outcomeNote: null, done: true });
  await page.goto("/todo");
  await expect(page.locator(".promise.is-kept").filter({ hasText: name("road") })).toContainText("Promise kept");
  await move(early!.id);
  await expect.poll(() => ended(a.t)).toEqual({ outcome: null, outcomeNote: null, done: false });
  const history = (await row(`SELECT "action" FROM "audit_logs" WHERE "entityId" = $1 ORDER BY "createdAt"`, [a.t])).map((x) => x.action);
  expect(history.filter((x) => x === "todo.fulfilled")).toHaveLength(1);
  expect(history.filter((x) => x === "todo.undone")).toHaveLength(1);
  errors();
});

test("a promise that cannot be done needs a reason; it is never just ticked", async ({ browser }) => {
  test.setTimeout(240_000);
  const a = await promise("bridge");
  const page = await signedInPage(browser, "one");
  await page.goto("/todo");
  const box = page.locator(".promise").filter({ hasText: name("bridge") });
  const pop = page.getByRole("alertdialog", { name: "Why can it not be done?" });
  await box.getByRole("button", { name: "Cannot be done" }).click();
  await pop.getByRole("button", { name: "OK" }).click();
  await expect(pop.locator(".form-answer.is-error")).toBeVisible();
  expect((await ended(a.t)).done).toBe(false);
  await pop.getByRole("button", { name: "No permission" }).click();
  await pop.getByRole("button", { name: "OK" }).dblclick();
  await expect(box.locator(":scope.is-not")).toContainText("No permission");
  expect(await ended(a.t)).toEqual({ outcome: "cannot", outcomeNote: "No permission", done: true });
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'todo.cannot'`, [a.t])).toHaveLength(1);
  await box.getByRole("button", { name: "Open it again" }).click();
  await page.getByRole("alertdialog", { name: "Not done yet?" }).getByRole("button", { name: "OK" }).click();
  await expect.poll(async () => (await ended(a.t)).done).toBe(false);
  // The reason stays in the history.
  expect(JSON.stringify(await row(`SELECT "before" FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'todo.undone'`, [a.t]))).toContain("No permission");

  // A tick sent for something that is a promise by now is refused by the server.
  const plain = await id(`INSERT INTO "todos" ("id","text","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [name("plain")]);
  await page.goto("/todo");
  const tick = page.locator(".todo-row").filter({ hasText: name("plain") });
  await row(`UPDATE "todos" SET "programmeId" = $2::uuid WHERE "id" = $1::uuid`, [plain, a.p]);
  await tick.click();
  await page.getByRole("alertdialog", { name: "Is this done?" }).getByRole("button", { name: "OK" }).click();
  await expect(page.locator(".form-answer.is-error:visible").first()).toBeVisible();
  expect((await ended(plain)).done).toBe(false);
  await row(`DELETE FROM "todos" WHERE "id" = $1::uuid`, [plain]);
});

test("Parliament: one picture on the add page, with days, times and messages off; it can be changed", async ({ browser }) => {
  test.setTimeout(300_000);
  await row(`UPDATE "member" SET "post" = 'LS' WHERE "id" = 1`);
  const page = await signedInPage(browser, "one");
  const errors = noConsoleErrors(page);
  await page.goto(`/programmes/new?date=${day(8)}`);
  await page.getByRole("button", { name: "Add Parliament to the schedule" }).click();
  const sheet = page.getByRole("dialog", { name: "Add Parliament to the schedule" });
  await sheet.getByLabel("Until day").fill(day(9));
  await sheet.getByLabel("Leave out Saturdays and Sundays").uncheck();
  await sheet.locator("#time").fill("11:00 am");
  await sheet.locator("#end").fill("10:00 am");
  await sheet.getByRole("button", { name: "Add", exact: true }).click();
  await expect(sheet.locator(".form-answer.is-error, .popup .form-answer").or(page.getByRole("alertdialog")).first()).toBeVisible();
  await expect(page.getByText("The end has to be after the start.").first()).toBeVisible();
  expect(await sittings()).toHaveLength(0);
  const ok = page.getByRole("alertdialog").getByRole("button", { name: "OK" });
  if (await ok.isVisible()) await ok.click();
  await sheet.locator("#end").fill("5:30 pm");
  // The second day begins at another time; an end before its start is refused there.
  await sheet.getByText("Another time on some days").click();
  await sheet.locator("button.own-day").nth(1).click();
  await expect(sheet.locator(`#time-${day(9)}`)).toHaveValue("11:00 AM");
  await sheet.locator(`#time-${day(9)}`).fill("2:00 pm");
  await sheet.locator(`#end-${day(9)}`).fill("1:00 pm");
  await sheet.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("The end has to be after the start.").first()).toBeVisible();
  if (await ok.isVisible()) await ok.click();
  expect(await sittings()).toHaveLength(0);
  await sheet.locator(`#end-${day(9)}`).fill("8:00 pm");
  await sheet.getByRole("button", { name: "Add", exact: true }).dblclick();
  await anyway(page, async () => (await sittings()).length > 0);
  await page.waitForURL(new RegExp(`/calendar\\?m=${month}&d=${day(8)}`));
  const made = await sittings();
  expect(made.map((x) => [x.kind, x.from, x.until, x.quiet])).toEqual([
    ["parliament", `${day(8)} 11:00`, "17:30", true],
    ["parliament", `${day(9)} 14:00`, "20:00", true],
  ]);
  await expect(page.locator(`.cal-cell[href="/calendar/${day(9)}"] .parliament`)).toHaveCount(1);
  await expect(page.locator(".cal-day:visible")).toContainText("until 5:30 PM");

  // Its own page says the times; changing the end keeps the rest, and it can be told again.
  await page.goto(`/programmes/${made[0].id}`);
  await expect(page.locator(".inf-first:visible")).toContainText("11:00 AM – 5:30 PM");
  await expect(page.locator(".inf-first:visible")).toContainText(/No alerts to the (member|MP) during it/);
  await page.goto(`/programmes/${made[0].id}/edit`);
  await expect(page.locator(".kind-chips")).toHaveCount(0);
  await page.locator("#until").fill("6:00 pm");
  await page.getByLabel(/No alerts to the (member|MP)/).uncheck();
  await page.getByRole("button", { name: "Save", exact: false }).last().click();
  // Something another test left on a day beside it is told first.
  const told = page.getByRole("button", { name: "Save anyway" });
  const its = new RegExp(`/programmes/${made[0].id}$`);
  await expect(async () => expect(its.test(page.url()) || (await told.isVisible())).toBe(true)).toPass({ timeout: 20_000 });
  if (await told.isVisible()) await told.click();
  await page.waitForURL(its);
  expect((await sittings())[0]).toMatchObject({ from: `${day(8)} 11:00`, until: "18:00", quiet: false });

  // Another programme inside the sitting is a clash that is told first.
  await page.goto(`/programmes/new?date=${day(8)}`);
  await page.locator("#title").fill(name("lunch"));
  await page.locator("#start").fill("3:00 pm");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Parliament");
  expect(await row(`SELECT 1 FROM "programmes" WHERE "title" = $1`, [name("lunch")])).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  errors();
});

test("the assembly: for its member the same picture says assembly, and the calendar shows it", async ({ browser }) => {
  test.setTimeout(240_000);
  await row(`UPDATE "member" SET "post" = 'MLA' WHERE "id" = 1`);
  const page = await signedInPage(browser, "one");
  await page.goto(`/programmes/new?date=${day(15)}`);
  await expect(page.getByRole("button", { name: /Parliament/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Add an assembly sitting" }).click();
  const sheet = page.getByRole("dialog", { name: "Add an assembly sitting" });
  await sheet.getByRole("button", { name: "Add", exact: true }).dblclick();
  await anyway(page, async () => (await sittings()).some((x) => x.kind === "assembly"));
  await page.waitForURL(/\/calendar\?/);
  expect((await sittings()).filter((x) => x.kind === "assembly").map((x) => [x.from, x.until])).toEqual([[`${day(15)} 09:00`, "13:30"]]);
  await expect(page.locator(`.cal-cell[href="/calendar/${day(15)}"] .assembly`)).toHaveCount(1);
  await page.goto(`/calendar/${day(15)}`);
  await expect(page.locator(".day-where")).toContainText("Assembly");
  await expect(page.locator(".tl-item").filter({ hasText: "Assembly" })).toContainText("Legislative Assembly, Thiruvananthapuram");
  await expect(page.getByRole("button", { name: "Add an assembly sitting" })).toHaveCount(0);
});

test("in a sitting the member's messages wait; the office gets its own; afterwards they come", async ({ browser }) => {
  test.setTimeout(300_000);
  if (!(await row(`SELECT 1 FROM "system_settings" WHERE "key" = 'telegram.botToken'`)).length) {
    const ga = await signedInPage(browser, "ga");
    await putBot(ga, TOKEN);
  }
  const who = [login("one").username, login("two").username];
  await row(`DELETE FROM "telegram_links" WHERE "userId" IN (SELECT "id" FROM "user" WHERE "username" = ANY($1))`, [who]);
  await row(`DELETE FROM "alert_recipients"`);
  for (const [i, chat] of [PA, MEMBER].entries()) {
    await row(`UPDATE "user" SET "alertLabel" = $2, "quietFrom" = NULL, "quietUntil" = NULL WHERE "username" = $1`, [who[i], i ? "executive" : "pa"]);
    await row(`INSERT INTO "telegram_links" ("id","userId","chatId","telegramUserId") SELECT gen_random_uuid(), "id", $2, $2 FROM "user" WHERE "username" = $1`, [who[i], String(chat)]);
  }
  const s = await id(`INSERT INTO "programmes" ("id","title","kind","quiet","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, 'parliament', true, (now() AT TIME ZONE 'UTC') - interval '20 minutes', (now() AT TIME ZONE 'UTC') + interval '3 hours', now()) RETURNING "id"`, [name("sitting")]);
  const a = await promise("told");
  await row(`UPDATE "todos" SET "doneAt" = now() AT TIME ZONE 'UTC', "outcome" = 'done', "outcomeNote" = 'by post', "doneById" = (SELECT "id" FROM "user" WHERE "username" = $2) WHERE "id" = $1::uuid`, [a.t, who[0]]);
  // Ways of today left there by other tests would say that they have left the sitting.
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "title" LIKE 'E2E %' AND "title" NOT LIKE 'E2E T26 %' AND "status" IN ('planned', 'attended') AND "startsAt" > (now() AT TIME ZONE 'UTC') - interval '1 day' AND "startsAt" < (now() AT TIME ZONE 'UTC') + interval '1 day'`);
  clearSent();
  const told = (chat: number) => sent(chat).filter((m) => String(m.text).includes(name("told")));
  const round = async () => {
    work([{ do: "refresh" }]);
    await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND ("todoId" IS NULL OR "todoId" <> $1::uuid)`, [a.t]);
    work([{ do: "jobs" }]);
  };
  await round();
  expect(told(PA)).toHaveLength(1);
  expect(sent(MEMBER)).toHaveLength(0);
  await round();
  expect(sent(MEMBER)).toHaveLength(0);
  // They set out for the next programme of the day before the sitting was over: no more waiting.
  const later = await id(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, (now() AT TIME ZONE 'UTC') + interval '10 minutes', (now() AT TIME ZONE 'UTC') + interval '1 hour', now()) RETURNING "id"`, [name("after")]);
  await row(`INSERT INTO "trips" ("id","programmeId","departedAt","updatedAt") VALUES (gen_random_uuid(), $1::uuid, now() AT TIME ZONE 'UTC', now())`, [later]);
  void s;
  await round();
  expect(told(MEMBER)).toHaveLength(1);
  expect(told(PA)).toHaveLength(1);
});

test("the green mark: at the programme on now, on the way between two, and still with reduced motion", async ({ browser }) => {
  test.setTimeout(240_000);
  const minute = Math.floor(((Date.now() / 60_000 + 330) % 1440 + 1440) % 1440);
  test.skip(minute < 10 || minute > 1380, "too close to midnight for three programmes on one day");
  // Nothing else of today, so that the places on the line are known. The rows are put back.
  const others = await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "status" IN ('planned', 'attended') AND "startsAt" + interval '330 minutes' >= date_trunc('day', (now() AT TIME ZONE 'UTC') + interval '330 minutes') AND "startsAt" + interval '330 minutes' < date_trunc('day', (now() AT TIME ZONE 'UTC') + interval '330 minutes') + interval '1 day' RETURNING "id", 'planned' AS "was"`);
  const add = (x: string, from: number, to: number) => id(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, (now() AT TIME ZONE 'UTC') + $2 * interval '1 minute', (now() AT TIME ZONE 'UTC') + $3 * interval '1 minute', now()) RETURNING "id"`, [name(x), from, to]);
  try {
    const p = await add("on now", -4, 30);
    await add("later", 45, 50);
    const page = await signedInPage(browser, "one");
    const errors = noConsoleErrors(page);
    await page.goto("/?tab=day");
    const mark = page.locator(".tl-now:visible");
    const at = async (x: string) => {
      const [m, i] = await Promise.all([mark.locator(".tl-here").boundingBox(), page.locator(".tl-item:visible", { hasText: name(x) }).boundingBox()]);
      return m!.y + m!.height / 2 - (i!.y + i!.height / 2);
    };
    await expect(mark).toHaveAttribute("data-at", "on");
    await expect.poll(async () => Math.abs(await at("on now"))).toBeLessThan(3);
    // On now and upcoming differ in word and colour (DECISIONS 85).
    const card = (x: string) => page.locator(".tl-item:visible", { hasText: name(x) });
    await expect(card("on now")).toHaveClass(/st-now/);
    await expect(card("on now")).toContainText("On now");
    await expect(card("later")).toHaveClass(/st-next/);
    await expect(card("later")).toContainText("Upcoming");
    expect(await mark.locator(".tl-here").evaluate((e) => getComputedStyle(e, "::before").animationName)).toBe("tl-ring");
    // "Left" is said: the mark is on the way to the next one, by itself after a reload.
    await row(`UPDATE "programmes" SET "overAt" = (now() AT TIME ZONE 'UTC') - interval '1 minute' WHERE "id" = $1::uuid`, [p]);
    await page.reload();
    await expect(mark).toHaveAttribute("data-at", "between");
    await expect(card("on now")).toHaveClass(/st-ask/);
    await expect.poll(() => at("on now")).toBeGreaterThan(-1);
    expect(await at("later")).toBeLessThan(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await mark.locator(".tl-here").evaluate((e) => getComputedStyle(e, "::before").animationName)).toBe("none");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    errors();
  } finally {
    if (others.length) await row(`UPDATE "programmes" SET "status" = 'planned' WHERE "id" = ANY($1::uuid[])`, [others.map((x) => x.id)]);
  }
});
