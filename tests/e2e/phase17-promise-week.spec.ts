import { randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage, putBot } from "./helpers";
import { buttons, clearSent, sent, work } from "./telegram";

// The owner's wishes of 25 Dec 2026 (DECISIONS 42, 43): a promise on To do says at which programme it
// was made and opens it; ticking asks first; once done, Telegram tells it; the week scrolls date by
// date. Telegram is played (fake-google.mjs): no real chat is written to.

const tag = Math.random().toString(36).slice(2, 8);
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const ist = (n: number, from = Date.now()) => new Date(from + 330 * 60_000 + n * 86_400_000).toISOString().slice(0, 10);
const dmy = (k: string) => k.split("-").reverse().join("/");
const TOKEN = `123456789:${"A".repeat(35)}`;
const CHAT = randomInt(1_000_000, 9_000_000) * 1000 + 1;
const say = (x: string) => `E2E Say ${tag} ${x}`;
const told = (x: string) => sent(CHAT).filter((m) => String(m.text).includes(say(x)));

test.use({ actionTimeout: 20_000 });

async function promise(x: string, kind = "official") {
  const p = String((await row(`INSERT INTO "programmes" ("id","title","kind","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, $2, now() - interval '3 days', now() - interval '3 days' + interval '1 hour', now()) RETURNING "id"`, [`E2E Meet ${tag} ${x}`, kind]))[0].id);
  const t = String((await row(`INSERT INTO "todos" ("id","text","programmeId","updatedAt") VALUES (gen_random_uuid(), $1, $2::uuid, now()) RETURNING "id"`, [say(x), p]))[0].id);
  return { p, t };
}
const doneAt = async (t: string) => (await row(`SELECT "doneAt" FROM "todos" WHERE "id" = $1::uuid`, [t]))[0].doneAt;
/** One round of the worker with only the alerts of these promises open. */
async function round(ids: string[]) {
  work([{ do: "refresh" }]);
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND NOT ("todoId" = ANY($1::uuid[]) AND "todoId" IS NOT NULL)`, [ids]);
  work([{ do: "jobs" }]);
}

test.afterAll(async () => {
  await row(`DELETE FROM "telegram_links" WHERE "chatId" = $1`, [String(CHAT)]);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE $1`, [`E2E Meet ${tag}%`]);
  // The list shows 300 at most: what these runs leave would push out what the next ones look for.
  await row(`DELETE FROM "todos" WHERE "text" LIKE 'E2E Say %'`);
});

test("a promise: where it was made, asked before it is ticked, told on Telegram once", async ({ browser }) => {
  test.setTimeout(300_000);
  const ga = await signedInPage(browser, "ga");
  await putBot(ga, TOKEN);
  await row(`DELETE FROM "telegram_links" WHERE "userId" = (SELECT "id" FROM "user" WHERE "username" = $1)`, [login("one").username]);
  await row(`UPDATE "user" SET "alertLabel" = 'pa', "locale" = 'en', "quietFrom" = NULL, "quietUntil" = NULL WHERE "username" = $1`, [login("one").username]);
  await row(`DELETE FROM "alert_recipients"`);
  await row(`INSERT INTO "telegram_links" ("id","userId","chatId","telegramUserId") SELECT gen_random_uuid(), "id", $2, $2 FROM "user" WHERE "username" = $1`, [login("one").username, String(CHAT)]);
  const a = await promise("books");
  const b = await promise("secret", "private");
  clearSent();

  const page = await signedInPage(browser, "two");
  const clean = noConsoleErrors(page);
  await page.goto("/todo");
  const item = page.locator(".todo-list li").filter({ hasText: say("books") });
  const link = item.getByRole("link", { name: /^Promised at/ });
  await expect(link).toContainText(`E2E Meet ${tag} books`);
  await expect(link).toContainText(dmy(ist(-3)));
  await expect(link).toHaveAttribute("href", `/programmes/${a.p}`);
  // Private: not there at all for whoever does not see the programme (DECISIONS 127).
  await expect(page.locator(".todo-list li").filter({ hasText: say("secret") })).toHaveCount(0);
  // Chosen for it, they see it.
  await row(`INSERT INTO "programme_viewers" ("id","programmeId","userId") SELECT gen_random_uuid(), $1::uuid, "id" FROM "user" WHERE "username" = ANY($2)`, [b.p, [login("one").username, login("two").username]]);
  await page.reload();
  await expect(page.locator(".todo-list li").filter({ hasText: say("secret") })).toBeVisible();

  // It asks what was done; Cancel, Escape and OK without words change nothing.
  const ask = page.getByRole("alertdialog", { name: "What was done?" });
  const without = item.getByRole("button", { name: "Done without a work" });
  await without.click();
  await expect(ask).toContainText(say("books"));
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(ask).toBeHidden();
  await without.click();
  await page.keyboard.press("Escape");
  await expect(ask).toBeHidden();
  await without.click();
  await ask.getByRole("button", { name: "OK" }).click();
  await expect(ask.locator(".form-answer.is-error")).toBeVisible();
  expect(await doneAt(a.t)).toBeNull();

  // OK, tapped twice, closes it once.
  await ask.getByRole("textbox").fill("Sent by post");
  await ask.getByRole("button", { name: "OK" }).dblclick();
  await expect(item.locator(".promise.is-kept")).toContainText("Sent by post");
  await expect(ask).toBeHidden();
  expect(await doneAt(a.t)).not.toBeNull();
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'todo.done'`, [a.t])).toHaveLength(1);
  await row(`UPDATE "todos" SET "doneAt" = now(), "doneById" = (SELECT "id" FROM "user" WHERE "username" = $2) WHERE "id" = $1::uuid`, [b.t, login("ga").username]);

  await round([a.t, b.t]);
  expect(told("books")).toHaveLength(1);
  const m = told("books")[0];
  expect(String(m.text)).toContain(`Promised at: E2E Meet ${tag} books, ${dmy(ist(-3))}`);
  expect(String(m.text)).toContain("Marked done by");
  // The Global Admin's name and a private programme's name are never told.
  expect(told("secret")).toHaveLength(1);
  expect(String(told("secret")[0].text)).toContain("The office");
  expect(String(told("secret")[0].text)).not.toContain("E2E Meet");
  expect(buttons(m).every((x) => !x.callback_data)).toBe(true);
  // Another round tells nothing again.
  await round([a.t, b.t]);
  expect(told("books")).toHaveLength(1);

  // Ticked back, asked too.
  await item.getByRole("button", { name: "Open it again" }).click();
  await page.getByRole("alertdialog", { name: "Not done yet?" }).getByRole("button", { name: "OK" }).click();
  await expect(item.locator(".promise.is-kept")).toHaveCount(0);
  await expect.poll(() => doneAt(a.t)).toBeNull();

  // Deleting asks too: Cancel keeps it, OK twice deletes it once, and its alerts close.
  const bin = page.locator(".todo-list li").filter({ hasText: say("secret") }).getByRole("button", { name: /^Delete: / });
  const drop = page.getByRole("alertdialog", { name: "Delete this?" });
  await bin.click();
  await drop.getByRole("button", { name: "Cancel" }).click();
  await expect(drop).toBeHidden();
  expect(await row(`SELECT 1 FROM "todos" WHERE "id" = $1::uuid`, [b.t])).toHaveLength(1);
  await bin.click();
  await drop.getByRole("button", { name: "OK" }).dblclick();
  await expect(page.locator(".todo-list li").filter({ hasText: say("secret") })).toHaveCount(0);
  expect(await row(`SELECT 1 FROM "todos" WHERE "id" = $1::uuid`, [b.t])).toHaveLength(0);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'todo.delete'`, [b.t])).toHaveLength(1);
  expect(await row(`SELECT 1 FROM "alerts" WHERE "todoId" = $1::uuid AND ("state" = 'open' OR "programmeId" IS NULL)`, [b.t])).toHaveLength(0);

  await link.click();
  await page.waitForURL(new RegExp(`/programmes/${a.p}`));
  await expect(page.getByRole("heading", { name: `E2E Meet ${tag} books` })).toBeVisible();
  clean();
});

test("the week moves date by date: scrolling the dates, a swipe on the list, the arrows", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.setViewportSize({ width: 390, height: 800 });
  const start = ist(40);
  const day = (n: number) => ist(40 + n);
  await page.goto(`/calendar?v=w&w=${start}`);
  const strip = page.locator(".cal-days:visible");
  const seen = () =>
    strip.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return [...el.children].filter((c) => c.getBoundingClientRect().left >= box.left - 2 && c.getBoundingClientRect().right <= box.right + 2).map((c) => c.getAttribute("href")!.slice(-10));
    });
  await expect.poll(seen).toEqual([0, 1, 2, 3, 4, 5, 6].map(day));

  // Three dates to the right, then five to the left.
  await strip.evaluate((el) => el.scrollBy({ left: (el.clientWidth / 7) * 3, behavior: "smooth" }));
  await page.waitForURL(new RegExp(`w=${day(3)}`));
  await expect.poll(seen).toEqual([3, 4, 5, 6, 7, 8, 9].map(day));
  await strip.evaluate((el) => el.scrollBy({ left: -(el.clientWidth / 7) * 5, behavior: "smooth" }));
  await page.waitForURL(new RegExp(`w=${day(-2)}`));
  await expect.poll(seen).toEqual([-2, -1, 0, 1, 2, 3, 4].map(day));

  // A swipe over the list: one day; one that goes up and down is only a scroll.
  const swipe = (dx: number, dy: number) =>
    page.locator(".cal-week:visible").evaluate(
      (el, [x, y]) => {
        const t = (cx: number, cy: number) => new Touch({ identifier: 1, target: el, clientX: cx, clientY: cy });
        el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [t(200, 400)], changedTouches: [t(200, 400)] }));
        el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [t(200 + x, 400 + y)] }));
      },
      [dx, dy],
    );
  await swipe(-100, 10);
  await page.waitForURL(new RegExp(`w=${day(-1)}`));
  await expect.poll(seen).toEqual([-1, 0, 1, 2, 3, 4, 5].map(day));
  await swipe(-80, 200);
  await page.waitForTimeout(600);
  expect(page.url()).toContain(`w=${day(-1)}`);

  await page.getByRole("link", { name: "Next week" }).click();
  await page.waitForURL(new RegExp(`w=${day(6)}`));
  await expect.poll(seen).toEqual([6, 7, 8, 9, 10, 11, 12].map(day));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await strip.locator(`a[href$="${day(7)}"]`).click();
  await page.waitForURL(new RegExp(`/calendar/${day(7)}$`));
  clean();
});

test("a promise of a deleted private programme is told to people with a login only", async () => {
  test.setTimeout(120_000);
  const who = String((await row(`INSERT INTO "people" ("id","name","role","updatedAt") VALUES (gen_random_uuid(), $1, 'staff', now()) RETURNING "id"`, [`E2E Along ${tag}`]))[0].id);
  await row(`INSERT INTO "alert_recipients" ("alert","executive","pa","along","driver","updatedAt") VALUES ('taskDone', true, true, true, true, now()) ON CONFLICT ("alert") DO UPDATE SET "along" = true, "driver" = true`);
  try {
    const open = await promise("open");
    const gone = await promise("gone", "private");
    await row(`DELETE FROM "programmes" WHERE "id" = $1::uuid`, [gone.p]);
    await row(`UPDATE "todos" SET "doneAt" = now() WHERE "id" = ANY($1::uuid[])`, [[open.t, gone.t]]);
    await round([open.t, gone.t]);
    const got = (t: string) => row(`SELECT d."personId", d."userId" FROM "alert_deliveries" d JOIN "alerts" a ON a."id" = d."alertId" WHERE a."todoId" = $1::uuid`, [t]);
    // The one of an open programme does reach them, so the check below means something.
    expect((await got(open.t)).some((d) => d.personId === who)).toBe(true);
    expect((await got(gone.t)).length).toBeGreaterThan(0);
    expect((await got(gone.t)).filter((d) => d.personId)).toHaveLength(0);
  } finally {
    await row(`DELETE FROM "alert_recipients" WHERE "alert" = 'taskDone'`);
    await row(`UPDATE "people" SET "active" = false WHERE "id" = $1::uuid`, [who]);
  }
});

test("odd dates in the address of the week open a week, never an error", async ({ browser }) => {
  const page = await signedInPage(browser, "one");
  for (const w of ["0100-01-05", "9999-12-20", "2026-02-30", "%202026-12-23", "x"]) {
    await page.goto(`/calendar?v=w&w=${w}`);
    await expect(page.locator(".cal-days:visible"), w).toBeVisible();
  }
});

test("a finger moves between the tabs: programme, settings, profile, day; not from a scrolling row or in a popup", async ({ browser }) => {
  test.setTimeout(240_000);
  const { p } = await promise("tabs");
  const signed = await signedInPage(browser, "one");
  const ctx = await browser.newContext({ storageState: await signed.context().storageState(), viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const clean = noConsoleErrors(page);
  const cdp = await ctx.newCDPSession(page);
  /** A real finger, as the browser sees it. */
  const drag = async (dx: number, dy = 0, y = 450) => {
    const x = 195 - dx / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  /** Opened and working: a finger before that does nothing anywhere. */
  const open = async (url: string) => {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
  };
  await open(`/programmes/${p}`);
  const tab = page.getByRole("tab", { selected: true });
  const tabs = await page.getByRole("tab").allTextContents();
  await expect(tab).toHaveText(tabs[0]);
  await drag(-160);
  await expect(tab).toHaveText(tabs[1]);
  await drag(-160);
  await expect(tab).toHaveText(tabs[2]);
  await drag(160);
  await expect(tab).toHaveText(tabs[1]);
  // Up and down is a scroll; past the first one nothing happens.
  await drag(-60, -200, 600);
  await expect(tab).toHaveText(tabs[1]);
  await drag(160);
  await drag(160);
  await expect(tab).toHaveText(tabs[0]);

  await open("/settings?tab=office");
  await expect(page.locator(".chips:visible [aria-current]")).toHaveText(/^(MP|MLA)$/);
  await drag(-160);
  await page.waitForURL(/tab=funds/, { timeout: 20_000 });
  await expect(page.locator(".chips:visible [aria-current]")).toHaveText("Funds");
  await drag(-160);
  await page.waitForURL(/\/settings\/people$/, { timeout: 20_000 });
  await expect(page.locator(".chips:visible [aria-current]")).toHaveText("People and vehicles");
  await drag(-160);
  await page.waitForURL(/tab=mine/, { timeout: 20_000 });
  // The row of menus itself only scrolls.
  const bar = (await page.locator(".chips:visible").boundingBox())!;
  await drag(-100, 0, bar.y + bar.height / 2);
  await page.waitForTimeout(500);
  expect(page.url()).toContain("tab=mine");

  await open("/profile");
  await drag(-160);
  await page.waitForURL(/\/profile\/me/);
  await open(`/calendar/${ist(40)}`);
  await drag(-160);
  await page.waitForURL(new RegExp(`/calendar/${ist(41)}`));
  await open("/calendar?m=2026-12");
  await drag(160);
  await page.waitForURL(/m=2026-11/);
  // The week's dates under a real finger.
  await open(`/calendar?v=w&w=${ist(40)}`);
  const strip = (await page.locator(".cal-days:visible").boundingBox())!;
  await drag(-165, 0, strip.y + 30);
  await expect.poll(() => new URL(page.url()).searchParams.get("w")).not.toBe(ist(40));

  // A question on the screen is answered first.
  await open("/todo");
  await open(`/programmes/${p}?tab=promises`);
  await page.getByRole("button", { name: "Cannot be done" }).first().tap();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  const before = page.url();
  await drag(160);
  await page.waitForTimeout(400);
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(page.url()).toBe(before);
  clean();
  await ctx.close();
});

test("a work made from a promise: chosen once, linked both ways, its stage on To do", async ({ browser }) => {
  test.setTimeout(240_000);
  const member = (await row(`SELECT "termTo"::text AS "to" FROM "member" WHERE "id" = 1`))[0];
  test.skip(!member || String(member.to) < ist(0), "needs a member whose term runs");
  const a = await promise("library");
  const s = await promise("hush", "private");
  // The list has a search box only when it is long.
  for (let i = 0; i < 7; i++) await promise(`more ${i}`);
  const fund = String((await row(`INSERT INTO "funds" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [say("fund")]))[0].id);
  const cat = String((await row(`INSERT INTO "fund_categories" ("id","fundId","name","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, now()) RETURNING "id"`, [fund, say("cat")]))[0].id);
  const page = await signedInPage(browser, "one");
  const other = await signedInPage(browser, "two");
  const clean = noConsoleErrors(page);
  const pick = async (p: typeof page, x: string) => {
    await p.goto(`/fund/work/new?category=${cat}`);
    await p.getByRole("button", { name: "Take from To do" }).click();
    const sheet = p.locator("dialog[open]");
    await sheet.getByRole("searchbox").fill(tag);
    await expect(sheet.locator(".list-row").filter({ hasText: say(x) })).toBeVisible();
    // That of a private programme is not offered to whoever does not see it.
    await expect(sheet.locator(".list-row").filter({ hasText: say("hush") })).toHaveCount(0);
    await sheet.locator(".list-row").filter({ hasText: say(x) }).click();
    await expect(p.getByLabel("Name of the work")).toHaveValue(say(x));
    await p.getByLabel("Amount (₹)").fill("1,00,000");
  };
  await pick(page, "library");
  await pick(other, "library");
  await page.getByRole("button", { name: "Add", exact: true }).dblclick();
  await page.waitForURL(/\/fund\/work\/[0-9a-f-]{36}$/);
  const w = page.url().split("/").pop()!;
  expect(await row(`SELECT "workId" FROM "todos" WHERE "id" = $1::uuid`, [a.t])).toEqual([{ workId: w }]);
  expect(await row(`SELECT 1 FROM "works" WHERE "categoryId" = $1::uuid`, [cat])).toHaveLength(1);
  // Somebody else chose the same one meanwhile: told, and no second work.
  await other.getByRole("button", { name: "Add", exact: true }).click();
  await expect(other.locator(".form-answer[role=alert]")).toContainText("has a work already");
  expect(await row(`SELECT 1 FROM "works" WHERE "categoryId" = $1::uuid`, [cat])).toHaveLength(1);

  // To do shows the work and its stage, and opens it; the work names the programme.
  const stage = String((await row(`SELECT s."name" FROM "work_moves" m JOIN "work_stages" s ON s."id" = m."stageId" WHERE m."workId" = $1::uuid`, [w]))[0].name);
  await page.goto("/todo");
  const link = page.locator(".todo-list li").filter({ hasText: say("library") }).locator(`a[href="/fund/work/${w}"]`);
  await expect(link).toContainText(stage);
  await link.click();
  await page.waitForURL(new RegExp(`/fund/work/${w}`));
  await page.getByRole("tab", { name: "Details" }).click();
  await expect(page.locator(".list-row:visible").filter({ hasText: say("library") })).toContainText(`E2E Meet ${tag} library`);
  await page.goto(`/programmes/${a.p}?tab=promises`);
  await expect(page.locator(`a[href="/fund/work/${w}"]:visible`)).toContainText(stage);
  // Taken: no longer offered; the work taken off: offered again.
  const offered = async () => {
    await page.goto(`/fund/work/new?category=${cat}`);
    await page.getByRole("button", { name: "Take from To do" }).click();
    await page.locator("dialog[open]").getByRole("searchbox").fill(tag);
    return page.locator("dialog[open] .list-row").filter({ hasText: say("library") }).count();
  };
  expect(await offered()).toBe(0);
  await row(`UPDATE "works" SET "removedAt" = now() WHERE "id" = $1::uuid`, [w]);
  expect(await offered()).toBe(1);
  // A work of the same name added a moment before by the same person is not taken for a second tap.
  const again = await promise("again");
  await page.goto(`/fund/work/new?category=${cat}`);
  await page.getByLabel("Name of the work").fill(say("again"));
  await page.getByLabel("Amount (₹)").fill("50,000");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.waitForURL(/\/fund\/work\/[0-9a-f-]{36}$/);
  await pick(page, "again");
  await page.getByRole("button", { name: "Add", exact: true }).dblclick();
  await page.waitForURL(/\/fund\/work\/[0-9a-f-]{36}$/);
  expect(await row(`SELECT "workId" FROM "todos" WHERE "id" = $1::uuid`, [again.t])).toEqual([{ workId: page.url().split("/").pop() }]);
  expect(await row(`SELECT 1 FROM "works" WHERE "categoryId" = $1::uuid AND "name" = $2`, [cat, say("again")])).toHaveLength(2);
  await row(`DELETE FROM "todos" WHERE "id" = $1::uuid`, [s.t]);
  clean();
});
