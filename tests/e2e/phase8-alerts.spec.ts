import { createECDH, randomInt } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { drivesTo, login, noConsoleErrors, openKey, query, signedInPage } from "./helpers";
import { buttons, clearSent, pushed, says, sent, shares, taps, work, type Btn } from "./telegram";

// Phase 8: alerts in Telegram and on ഇന്ന്. The bot, linking, the first answer counts (double press,
// two people, app and Telegram), another time, who may press, quiet hours, blocked chat, no double
// sending. Telegram itself is played (fake-google.mjs): no real chat is ever written to.

const tag = Date.now().toString(36);
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[] = []) => String((await row(sql, p))[0].id);
const ist = (n = 0) => new Date(Date.now() + 330 * 60_000 + n * 86_400_000).toISOString().slice(0, 10);
const at = (hhmm: string, n = 0) => `${ist(n)}T${hhmm}:00+05:30`;
const TOKEN = `123456789:${"A".repeat(35)}`;
// Chats of this run only; never one that ends in 403 (those have blocked the bot).
const chat = () => randomInt(1_000_000, 9_000_000) * 1000 + 1;
const ONE = chat();
const TWO = chat();
const DRIVER = chat();
const user = (who: "ga" | "one" | "two") => id(`SELECT "id" FROM "user" WHERE "username" = $1`, [login(who).username]);
const button = (m: Record<string, unknown>, text: string | RegExp): Btn => {
  const b = buttons(m).find((x) => (typeof text === "string" ? x.text === text : text.test(x.text)));
  if (!b?.callback_data) throw new Error(`no button ${text} in ${JSON.stringify(buttons(m))}`);
  return b;
};
/** Alerts other tests left open would fill the messages; the test database only. */
const onlyMine = (alertIds: string[]) => row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND NOT ("id" = ANY($1::uuid[]))`, [alertIds]);
const alertOf = (column: "programmeId" | "workId", x: string) => row(`SELECT * FROM "alerts" WHERE "${column}" = $1::uuid ORDER BY "createdAt"`, [x]);

test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000 });

test.beforeAll(async () => {
  clearSent();
  // Logins as a new office has them: messages in English for these checks.
  await row(`DELETE FROM "telegram_links" WHERE "userId" IN (SELECT "id" FROM "user" WHERE "username" LIKE 'e2e\\_%')`);
  await row(`UPDATE "user" SET "alertLabel" = 'pa', "locale" = 'en', "quietFrom" = NULL, "quietUntil" = NULL WHERE "username" IN ($1, $2)`, [login("one").username, login("two").username]);
  await row(`DELETE FROM "alert_recipients"`);
});

// Chats linked here are gone afterwards, so the next run starts as a new office.
test.afterAll(() => row(`DELETE FROM "telegram_links" WHERE "userId" IN (SELECT "id" FROM "user" WHERE "username" LIKE 'e2e\\_%')`));

async function saveBot(page: Page, token: string) {
  await page.goto("/settings/system");
  await openKey(page, "bot");
  await page.getByLabel("Bot token").fill(token);
  await page.getByRole("button", { name: /Save the bot|Change the bot/ }).click();
}

test("Global Admin: the bot, labels, limits; others are refused", async ({ browser }) => {
  test.setTimeout(300_000);
  const ga = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(ga);
  await saveBot(ga, "not a token");
  await expect(ga.getByText("Telegram does not know this token.")).toBeVisible();
  await saveBot(ga, `123456789:${"wrong".repeat(7)}`);
  await expect(ga.getByText("Telegram does not know this token.")).toBeVisible();
  await saveBot(ga, TOKEN);
  await expect(ga.getByText("Added · @es_test_bot")).toBeVisible();
  expect(await ga.content()).not.toContain(TOKEN);
  const kept = await row(`SELECT "value", "secret" FROM "system_settings" WHERE "key" = 'telegram.botToken'`);
  expect(kept[0].secret).toBe(true);
  expect(String(kept[0].value)).not.toContain("AAAA");
  expect(JSON.stringify(await row(`SELECT * FROM "audit_logs" WHERE "action" = 'system.bot.save'`))).not.toContain("AAAA");

  // Only one login is the member's: it is looked after on their own page and offered nowhere else (owner, 30 Dec 2026).
  await row(`UPDATE "user" SET "alertLabel" = 'executive' WHERE "username" = $1`, [login("one").username]);
  await ga.goto(`/settings/logins/${await user("one")}`);
  await ga.waitForURL(/\/settings\/member$/);
  await expect(ga.locator(".sys-state:visible")).toContainText(login("one").username);
  await expect(ga.getByRole("button", { name: "Add login" })).toHaveCount(0);
  await ga.goto(`/settings/logins/${await user("two")}`);
  await expect(ga.getByRole("button", { name: "No alerts" })).toBeVisible();
  await expect(ga.getByRole("button", { name: /^(MP|MLA)$/ })).toHaveCount(0);

  await ga.goto("/settings/alerts");
  await expect(ga.getByText("Not reached by Telegram")).toBeVisible();
  // The time of the day's schedule has a form of its own on this page.
  const left = ga.getByLabel(/Ask “Left yet\?”/);
  const save = ga.locator("form").filter({ has: left }).getByRole("button", { name: "Save", exact: true });
  await left.fill("2");
  await save.click();
  await expect(ga.getByText("Give a whole number, or leave it empty.")).toBeVisible();
  await left.fill("20");
  await save.click();
  await expect(ga.getByText("Saved.")).toBeVisible();
  clean();

  const one = await signedInPage(browser, "one");
  for (const path of ["/settings/system", "/settings/alerts", `/settings/logins/${await user("two")}`]) expect((await one.request.get(path)).status(), path).toBe(404);
});

test("linking: password and a one-time code for a login, the shared phone for a driver", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto("/settings/telegram");
  await page.getByLabel("Your password").fill("not the password");
  await page.getByRole("button", { name: "Link Telegram" }).click();
  await expect(page.locator(".form-answer.is-error")).toBeVisible();
  await page.getByLabel("Your password").fill(login("one").password);
  await page.getByRole("button", { name: "Link Telegram" }).click();
  const link = page.getByRole("link", { name: "Open Telegram" });
  await expect(link).toHaveAttribute("href", /^https:\/\/t\.me\/es_test_bot\?start=[\w-]{32}$/);
  const code = new URL((await link.getAttribute("href"))!).searchParams.get("start")!;
  // The code is not kept as it is, and works once.
  expect(await row(`SELECT 1 FROM "telegram_codes" WHERE "codeHash" = $1`, [code])).toHaveLength(0);
  const other = chat();
  work([{ do: "updates", list: [says(other, `/start ${"x".repeat(32)}`), says(ONE, `/start ${code}`), says(other, `/start ${code}`)] }]);
  expect(await row(`SELECT "chatId" FROM "telegram_links" WHERE "userId" = $1`, [await user("one")])).toEqual([{ chatId: String(ONE) }]);
  expect(sent(other).filter((m) => String(m.text).includes("no longer works"))).toHaveLength(2);
  await page.goto("/settings/telegram");
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();

  // The test message: once a minute; its button says that it reached them.
  await page.getByRole("button", { name: "Send a test message" }).dblclick();
  await expect.poll(() => sent(ONE).filter((m) => String(m.text).includes("This is a test")).length).toBe(1);
  await page.getByRole("button", { name: "Send a test message" }).click();
  await expect(page.getByText("A test was sent just now.")).toBeVisible();
  const m = sent(ONE).at(-1)!;
  work([{ do: "updates", list: [taps(ONE, button(m, "I got it").callback_data!, m)] }]);
  await page.reload();
  await expect(page.getByText(/Test received/)).toBeVisible();
  clean();

  // The second login, straight in the test database.
  await row(`INSERT INTO "telegram_links" ("id","userId","chatId","telegramUserId") VALUES (gen_random_uuid(), $1, $2, $2)`, [await user("two"), String(TWO)]);

  // A driver: added in the app with a phone, then shares it. Somebody else's contact is refused.
  await page.goto("/settings/people/new");
  const phone = `98${randomInt(10_000_000, 99_999_999)}`;
  await page.getByLabel("Name", { exact: true }).fill(`E2E Alert driver ${tag}`);
  await page.getByLabel("Drives a vehicle").check();
  await page.getByLabel("Phone").fill(phone);
  await page.getByRole("button", { name: "Add a person" }).click();
  await page.waitForURL(/\/settings\/people$/);
  const driver = await id(`SELECT "id" FROM "people" WHERE "name" = $1`, [`E2E Alert driver ${tag}`]);
  work([{ do: "updates", list: [says(DRIVER, "/start"), shares(DRIVER, `91${phone}`, 5), shares(DRIVER, "919000000000")] }]);
  expect(await row(`SELECT 1 FROM "telegram_links" WHERE "personId" = $1::uuid`, [driver])).toHaveLength(0);
  work([{ do: "updates", list: [shares(DRIVER, `+91${phone}`)] }]);
  expect(await row(`SELECT 1 FROM "telegram_links" WHERE "personId" = $1::uuid AND "chatId" = $2`, [driver, String(DRIVER)])).toHaveLength(1);
  await row(`UPDATE "people" SET "locale" = 'en' WHERE "id" = $1::uuid`, [driver]);
  await page.goto(`/settings/people/${driver}`);
  await expect(page.getByRole("button", { name: "End the Telegram link" })).toBeVisible();
});

async function programme(title: string, minutes: number, driver?: string) {
  const p = await id(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, now() + $2 * interval '1 minute', now() + ($2 + 90) * interval '1 minute', now()) RETURNING "id"`, [title, minutes]);
  if (driver) await drivesTo(p, driver);
  return p;
}
const driverId = () => id(`SELECT "id" FROM "people" WHERE "name" = $1`, [`E2E Alert driver ${tag}`]);
/** Makes the alerts, keeps only those of this programme or work, sends them. */
async function send(column: "programmeId" | "workId", x: string, when?: string) {
  work([{ do: "refresh", ...(when ? { at: when } : {}) }]);
  const mine = (await alertOf(column, x)).filter((a) => a.state === "open").map((a) => String(a.id));
  expect(mine).toHaveLength(1);
  await onlyMine(mine);
  work([{ do: "jobs", ...(when ? { at: when } : {}) }]);
  return mine[0];
}

test("left yet?: later tells the others, a double press and a second person do nothing", async () => {
  test.setTimeout(300_000);
  const title = `E2E Leave <b>${tag}</b> & co`;
  const p = await programme(title, 12, await driverId());
  clearSent();
  const alert = await send("programmeId", p);
  for (const c of [ONE, TWO, DRIVER]) {
    expect(sent(c), String(c)).toHaveLength(1);
    expect(String(sent(c)[0].text)).toContain(`E2E Leave &lt;b&gt;${tag}&lt;/b&gt; &amp; co`);
  }
  // A second run, or two workers at once, send nothing again.
  work([{ do: "jobs" }, { do: "jobs" }]);
  for (const c of [ONE, TWO, DRIVER]) expect(sent(c), String(c)).toHaveLength(1);

  // Buttons of somebody else's message, another account in the chat, a stranger: nothing happens.
  const [one, two, driver] = [sent(ONE)[0], sent(TWO)[0], sent(DRIVER)[0]];
  const stranger = chat();
  const left = button(one, "Left").callback_data!;
  work([{ do: "updates", list: [taps(TWO, left, two), taps(ONE, left, one, stranger), taps(stranger, left, one)] }]);
  expect((await alertOf("programmeId", p))[0].state).toBe("open");

  // The driver needs 10 more minutes; pressed twice at once, and the PA presses 20 at the same moment.
  const ten = button(driver, "10 min").callback_data!;
  work([{ do: "updates", together: true, list: [taps(DRIVER, ten, driver), taps(DRIVER, ten, driver), taps(TWO, button(two, "20 min").callback_data!, two)] }]);
  let rows = await alertOf("programmeId", p);
  expect(rows).toHaveLength(2);
  expect(rows[0].state).toBe("answered");
  expect([10, 20]).toContain(rows[0].answerValue);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'alert.later'`, [p])).toHaveLength(1);
  // The official time did not move; the others were told in a message of their own.
  expect((await row(`SELECT "version" FROM "programmes" WHERE "id" = $1::uuid`, [p]))[0].version).toBe(1);
  const late = [ONE, TWO, DRIVER].flatMap((c) => sent(c).filter((m) => /more before leaving/.test(String(m.text))));
  expect(late).toHaveLength(2);
  for (const c of [ONE, TWO, DRIVER]) {
    const edits = sent(c, "editMessageText");
    expect(edits, String(c)).toHaveLength(1);
    expect(edits[0].reply_markup).toBeUndefined();
  }

  // Asked again after that time, not before; now "Left" marks the trip once.
  work([{ do: "jobs" }]);
  expect(sent(DRIVER).filter((m) => buttons(m).length)).toHaveLength(1);
  await row(`UPDATE "alerts" SET "sendFrom" = now() - interval '1 minute' WHERE "id" = $1::uuid`, [rows[1].id]);
  work([{ do: "jobs" }]);
  const again = sent(DRIVER).filter((m) => buttons(m).length).at(-1)!;
  expect(sent(DRIVER).filter((m) => buttons(m).length)).toHaveLength(2);
  const go = button(again, "Left").callback_data!;
  work([{ do: "updates", together: true, list: [taps(DRIVER, go, again), taps(DRIVER, go, again)] }]);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" LIKE 'trip.%'`, [p])).toHaveLength(1);
  const history = await row(`SELECT "actorName", "channel" FROM "audit_logs" WHERE "entityId" = $1 AND "action" LIKE 'trip.%'`, [p]);
  expect(history[0]).toMatchObject({ actorName: `E2E Alert driver ${tag}`, channel: "telegram" });
  rows = await alertOf("programmeId", p);
  expect(rows.every((r) => r.state !== "open")).toBe(true);
  expect(alert).toBe(rows[0].id);
  // The first message's buttons are dead for good.
  work([{ do: "updates", list: [taps(DRIVER, ten, driver)] }]);
  expect(await alertOf("programmeId", p)).toHaveLength(2);
});

test("a private programme: only “a programme” in the message", async () => {
  test.setTimeout(200_000);
  const p = await programme(`E2E Secret ${tag}`, 10, await driverId());
  const hide = `Hideaway ${tag}`;
  await row(`INSERT INTO "places" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now())`, [hide]);
  await row(`UPDATE "programmes" SET "kind" = 'private', "placeId" = (SELECT "id" FROM "places" WHERE "name" = $2) WHERE "id" = $1::uuid`, [p, hide]);
  // One of the three was chosen to see it (DECISIONS 127): only they are told where.
  await row(`INSERT INTO "programme_viewers" ("id","programmeId","userId") VALUES (gen_random_uuid(), $1::uuid, $2)`, [p, await user("one")]);
  clearSent();
  await send("programmeId", p);
  expect(sent()).toHaveLength(3);
  expect(JSON.stringify(sent())).not.toContain("Secret");
  expect(JSON.stringify(sent(ONE))).toContain(hide);
  for (const other of [TWO, DRIVER]) expect(JSON.stringify(sent(other))).not.toContain(hide);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = $1::uuid`, [p]);
  // Called off: the alert closes by itself and its buttons go.
  work([{ do: "jobs" }]);
  expect((await alertOf("programmeId", p))[0].state).toBe("closed");
  expect(sent(ONE, "editMessageText")).toHaveLength(1);
});

async function stuckWork(name: string) {
  const stage = (await row(`SELECT "id" FROM "work_stages" WHERE "active" AND "mark" IS NULL ORDER BY "position" LIMIT 1`))[0];
  const fund = await id(`INSERT INTO "funds" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [`E2E Alert fund ${name}`]);
  const cat = await id(`INSERT INTO "fund_categories" ("id","fundId","name","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, now()) RETURNING "id"`, [fund, `Roads ${name}`]);
  const fy = Number(ist().slice(0, 4)) - (Number(ist().slice(5, 7)) < 4 ? 1 : 0);
  const w = await id(`INSERT INTO "works" ("id","categoryId","name","fy","since","sanctioned","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, $3, $4::date, 100000, now()) RETURNING "id"`, [cat, name, fy, ist(-300)]);
  await row(`INSERT INTO "work_moves" ("id","workId","stageId","onDay") VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3::date)`, [w, stage.id, ist(-200)]);
  return w;
}

test("a stuck file: another time in words, then answered on the Today page", async ({ browser }) => {
  test.setTimeout(400_000);
  test.skip((await row(`SELECT 1 FROM "work_stages" WHERE "active" AND "mark" IS NULL`)).length === 0, "the nine stages come from phase6-settings");
  const w = await stuckWork(`E2E Bridge ${tag}`);
  // A trip of today left there by another test would send its own question.
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "title" LIKE 'E2E %' AND "status" = 'planned' AND "startsAt" BETWEEN now() - interval '1 day' AND now() + interval '1 day'`);
  // Morning quiet hours hold it for one login only.
  await row(`UPDATE "user" SET "quietFrom" = 480, "quietUntil" = 660 WHERE "id" = $1`, [await user("two")]);
  clearSent();
  await send("workId", w, at("09:00"));
  expect(sent(ONE)).toHaveLength(1);
  expect(sent(TWO)).toHaveLength(0);
  work([{ do: "jobs", at: at("11:01") }]);
  expect(sent(TWO)).toHaveLength(1);
  expect(sent(DRIVER)).toHaveLength(0);

  const m = sent(ONE)[0];
  // "Where is the file now?" and back again.
  work([{ do: "updates", list: [taps(ONE, button(m, "File moved").callback_data!, m)] }]);
  const keys = sent(ONE, "editMessageReplyMarkup").at(-1)!;
  expect(buttons(keys).length).toBeGreaterThan(1);
  // Another time: an unclear answer is asked again and changes nothing; a clear one counts.
  work([{ do: "updates", list: [taps(ONE, button(m, "Another time").callback_data!, m), says(ONE, "maybe next month or so")] }]);
  expect((await alertOf("workId", w))[0].state).toBe("open");
  expect(String(sent(ONE).at(-1)!.text)).toContain("did not quite get that");
  work([{ do: "updates", list: [says(ONE, "10 days")] }]);
  const [first] = await alertOf("workId", w);
  expect(first).toMatchObject({ state: "answered", answer: "later", answerValue: 10, answeredVia: "telegram" });
  expect(String(sent(TWO, "editMessageText").at(-1)!.text)).toContain("10 days more");
  // Text without a question is no answer.
  work([{ do: "updates", list: [says(ONE, "20")] }]);
  expect(await row(`SELECT 1 FROM "work_extensions" e JOIN "work_moves" m ON m."id" = e."moveId" WHERE m."workId" = $1::uuid`, [w])).toHaveLength(1);

  // Eleven days later it still has not moved: the PA first, the executive the next day.
  await row(`UPDATE "user" SET "quietFrom" = NULL, "quietUntil" = NULL WHERE "id" = $1`, [await user("two")]);
  clearSent();
  await send("workId", w, at("09:00", 12));
  expect(sent(TWO)).toHaveLength(1);
  expect(sent(ONE)).toHaveLength(0);
  work([{ do: "jobs", at: at("09:00", 13) }]);
  expect(sent(ONE)).toHaveLength(1);

  // On Today both logins see it; the first answer counts, the second is told so.
  await row(`UPDATE "alerts" SET "sendFrom" = now() - interval '1 minute' WHERE "workId" = $1::uuid AND "state" = 'open'`, [w]);
  const one = await signedInPage(browser, "one");
  const two = await signedInPage(browser, "two");
  const clean = noConsoleErrors(one);
  for (const p of [one, two]) {
    await p.goto("/?tab=answers");
    await p.getByRole("button", { name: `Still waiting: E2E Bridge ${tag}` }).click();
    await expect(p.locator("dialog[open]").getByRole("link", { name: "File moved" })).toHaveAttribute("href", `/fund/work/${w}`);
  }
  await one.locator("dialog[open]").getByLabel("Another number of days").fill("abc");
  await one.locator("dialog[open]").getByRole("button", { name: "Send" }).click();
  await expect(one.locator("dialog[open]").getByRole("alert")).toBeVisible();
  await one.locator("dialog[open]").getByRole("button", { name: "I will call" }).dblclick();
  await expect(one.locator("dialog[open]")).toHaveCount(0);
  await two.locator("dialog[open]").getByRole("button", { name: "Let the PA see to it" }).click();
  await expect(two.getByText("Somebody has answered this already.")).toBeVisible();
  clean();
  const done = (await alertOf("workId", w)).filter((a) => a.kind === "fileStill" && a.state === "answered");
  expect(done).toHaveLength(1);
  expect(done[0]).toMatchObject({ answer: "call", answeredVia: "app" });
  work([{ do: "answers" }]);
  expect(String(sent(TWO, "editMessageText").at(-1)!.text)).toContain("will call about it");
  // Answered by the Global Admin: nobody else reads that name, whatever is stored (DECISIONS 41).
  const boss = (await row(`SELECT "id", "name" FROM "user" WHERE "username" = $1`, [login("ga").username]))[0];
  await row(`UPDATE "alerts" SET "answeredById" = $2, "answeredByPersonId" = NULL, "answeredName" = $3 WHERE "id" = $1::uuid`, [done[0].id, boss.id, boss.name]);
  await row(`UPDATE "alert_deliveries" SET "shownState" = 'open' WHERE "alertId" = $1::uuid`, [done[0].id]);
  work([{ do: "answers" }]);
  const shown = String(sent(TWO, "editMessageText").at(-1)!.text);
  expect(shown).toContain("The office will call about it");
  expect(shown).not.toContain(String(boss.name));
});

test("many at once become one list; a blocked chat is remembered and shown", async ({ browser }) => {
  test.setTimeout(300_000);
  test.skip((await row(`SELECT 1 FROM "work_stages" WHERE "active" AND "mark" IS NULL`)).length === 0, "the nine stages come from phase6-settings");
  const works: string[] = [];
  for (let i = 0; i < 5; i++) works.push(await stuckWork(`E2E Many ${tag} ${i}`));
  work([{ do: "refresh", at: at("09:00") }]);
  const mine = (await row(`SELECT "id" FROM "alerts" WHERE "workId" = ANY($1::uuid[]) AND "state" = 'open'`, [works])).map((r) => String(r.id));
  expect(mine).toHaveLength(5);
  await onlyMine(mine);
  await row(`UPDATE "telegram_links" SET "chatId" = '7000403', "telegramUserId" = '7000403' WHERE "chatId" = $1`, [String(TWO)]);
  clearSent();
  work([{ do: "jobs", at: at("09:00") }]);
  expect(sent(ONE)).toHaveLength(1);
  const list = sent(ONE)[0];
  expect(buttons(list)).toHaveLength(5);
  // A tap on one line opens it with its own buttons.
  work([{ do: "updates", list: [taps(ONE, buttons(list)[2].callback_data!, list)] }]);
  expect(buttons(sent(ONE)[1]).some((b) => b.text === "File moved")).toBe(true);
  expect(await row(`SELECT 1 FROM "telegram_links" WHERE "chatId" = '7000403' AND "refusedAt" IS NOT NULL`)).toHaveLength(1);
  const ga = await signedInPage(browser, "ga");
  await ga.goto("/settings/alerts");
  await expect(ga.locator(".list-row", { hasText: "E2E Office Two" })).toContainText("The bot is blocked on their phone");
  await onlyMine([]);
});

test("quiet hours, phone alerts and the end of a link", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const me = await user("one");
  await page.goto("/settings/telegram");
  await page.getByLabel("From", { exact: true }).fill("22:00");
  await page.locator("form").filter({ has: page.getByLabel("Until", { exact: true }) }).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Fill in both times, not the same, or leave both empty.")).toBeVisible();
  await page.getByLabel("Until", { exact: true }).fill("06:30");
  await page.locator("form").filter({ has: page.getByLabel("Until", { exact: true }) }).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  expect((await row(`SELECT "quietFrom", "quietUntil" FROM "user" WHERE "id" = $1`, [me]))[0]).toEqual({ quietFrom: 1320, quietUntil: 390 });

  // Phone alerts: the browser part is played, the rest is real. Two alerts waiting: no names in them.
  const ecdh = createECDH("prime256v1");
  const key = ecdh.generateKeys().toString("base64url");
  await row(`DELETE FROM "push_subscriptions" WHERE "userId" = $1`, [me]);
  const play = (endpoint: string) =>
    page.evaluate(
      ([endpoint, key]) => {
        const sub = { endpoint, toJSON: () => ({ keys: { p256dh: key, auth: btoa("0123456789abcdef").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_") } }) };
        const reg = { pushManager: { getSubscription: async () => sub, subscribe: async () => sub } };
        Notification.requestPermission = async () => "granted";
        Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: async () => reg, ready: Promise.resolve(reg) } });
      },
      [endpoint, key],
    );
  for (const [endpoint, ok] of [["https://169.254.169.254/latest", false], ["https://evil.example/push", false], [`https://fcm.googleapis.com/fcm/send/${tag}`, true]] as const) {
    await page.reload();
    await play(endpoint);
    await page.getByRole("button", { name: "Switch on here" }).click();
    await expect(page.getByText(ok ? "Alerts are on in this browser." : "Alerts could not be switched on here. Try again.")).toBeVisible();
  }
  const subs = await row(`SELECT "id", "sealed" FROM "push_subscriptions" WHERE "userId" = $1`, [me]);
  expect(subs).toHaveLength(1);
  expect(String(subs[0].sealed)).not.toContain("fcm");

  // "Left yet?" goes to the browser too, once, although the quiet hours are on.
  await row(`UPDATE "user" SET "quietFrom" = 0, "quietUntil" = 1439 WHERE "id" = $1`, [me]);
  const p = await programme(`E2E Push ${tag}`, 10);
  clearSent();
  await send("programmeId", p);
  work([{ do: "jobs" }]);
  expect(pushed().map((x) => x.status)).toEqual([201]);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = $1::uuid`, [p]);

  // Only one's own browser can be switched off.
  const two = await signedInPage(browser, "two");
  await two.goto("/settings/telegram");
  await expect(two.getByRole("button", { name: /^Switch off/ })).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: /^Switch off/ }).click();
  await page.getByRole("alertdialog", { name: "Remove this?" }).getByRole("button", { name: "OK" }).click();
  await expect.poll(async () => (await row(`SELECT 1 FROM "push_subscriptions" WHERE "userId" = $1`, [me])).length).toBe(0);

  await page.getByRole("button", { name: "End the Telegram link" }).click();
  await page.getByRole("alertdialog", { name: "End this?" }).getByRole("button", { name: "OK" }).click();
  await expect(page.getByLabel("Your password")).toBeVisible();
  expect(await row(`SELECT 1 FROM "telegram_links" WHERE "userId" = $1`, [me])).toHaveLength(0);
  clearSent();
  // An ended chat has no owner: nothing it says or presses does anything.
  work([{ do: "updates", list: [says(ONE, "/stop"), says(ONE, "10")] }]);
  expect(sent(ONE).every((m) => String(m.text).includes("the office's assistant"))).toBe(true);
  expect(pushed()).toHaveLength(0);
  clean();
});
