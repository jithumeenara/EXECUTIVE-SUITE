import { randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage, putBot } from "./helpers";
import { buttons, clearSent, says, sent, taps, work } from "./telegram";

// The owner's wishes of 25 Dec 2026 (DECISIONS 59-62): the day's schedule every morning, "schedule" asked in
// the chat, a stop at a work added to the day, the member's own login, and their post in place of "Executive".

const tag = Math.random().toString(36).slice(2, 8);
const name = (x: string) => `E2E Sheet ${tag} ${x}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[] = []) => String((await row(sql, p))[0].id);
const ist = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + n * 86_400_000));
const dmy = (d: string) => d.split("-").reverse().join("/");
const TOKEN = `123456789:${"A".repeat(35)}`;
const CHAT = randomInt(1_000_000, 9_000_000) * 1000 + 1;
const DRIVER = CHAT + 1;
const LNG = 70 + Math.random() * 1.5;
let day = "";
let driver = "";
let road = "";
let wasTime: unknown = null;
const at = (hhmm: string) => `${day}T${hhmm}:00+05:30`;
const texts = (chat: number) => sent(chat).map((m) => String(m.text));

async function programme(x: string, hhmm: string, lat: number, kind = "official") {
  const place = await id(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING "id"`, [name(`${x} place`), lat, LNG]);
  await row(`INSERT INTO "programmes" ("id","title","kind","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3::timestamptz AT TIME ZONE 'UTC', ($3::timestamptz + interval '1 hour') AT TIME ZONE 'UTC', $4::uuid, now())`, [name(x), kind, at(hhmm), place]);
}
/** One round of the worker with nothing but this day's two messages open. */
async function round(hhmm: string) {
  work([{ do: "refresh", at: at(hhmm) }]);
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND "key" NOT IN ($1, $2)`, [`onTheWay:${day}`, `daySheet:${day}`]);
  work([{ do: "jobs", at: at(hhmm) }]);
}

test.use({ actionTimeout: 20_000 });

test.beforeAll(async () => {
  clearSent();
  let n = 400 + randomInt(1500);
  while ((await row(`SELECT 1 FROM "programmes" WHERE "startsAt" BETWEEN $1::date AND $2::date`, [ist(n - 5), ist(n + 2)])).length || (await row(`SELECT 1 FROM "alerts" WHERE "key" IN ($1, $2)`, [`onTheWay:${ist(n)}`, `daySheet:${ist(n)}`])).length) n += 5;
  day = ist(n);
  const fund = await id(`INSERT INTO "funds" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [name("fund")]);
  const cat = await id(`INSERT INTO "fund_categories" ("id","fundId","name","updatedAt") VALUES (gen_random_uuid(), $1::uuid, 'roads', now()) RETURNING "id"`, [fund]);
  road = await id(`INSERT INTO "works" ("id","categoryId","name","place","fy","since","sanctioned","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, $3, 2026, '2026-04-01', 50000000, 10.2, $4, now()) RETURNING "id"`, [cat, name("road"), name("junction"), LNG]);
  await programme("first", "10:00", 10.0);
  await programme("last", "17:00", 10.4);
  await programme("secret", "20:30", 10.4, "private");
  driver = await id(`INSERT INTO "people" ("id","name","role","locale","updatedAt") VALUES (gen_random_uuid(), $1, 'driver', 'en', now()) RETURNING "id"`, [name("driver")]);
  await row(`DELETE FROM "telegram_links" WHERE "userId" = (SELECT "id" FROM "user" WHERE "username" = $1)`, [login("one").username]);
  await row(`UPDATE "user" SET "alertLabel" = 'pa', "locale" = 'en', "quietFrom" = NULL, "quietUntil" = NULL WHERE "username" = $1`, [login("one").username]);
  await row(`INSERT INTO "telegram_links" ("id","userId","chatId","telegramUserId") SELECT gen_random_uuid(), "id", $2, $2 FROM "user" WHERE "username" = $1`, [login("one").username, String(CHAT)]);
  await row(`INSERT INTO "telegram_links" ("id","personId","chatId","telegramUserId") VALUES (gen_random_uuid(), $1::uuid, $2, $2)`, [driver, String(DRIVER)]);
  await row(`DELETE FROM "alert_recipients"`);
  wasTime = (await row(`SELECT "value" FROM "system_settings" WHERE "key" = 'alerts.sheetTime'`))[0]?.value ?? null;
  await row(`DELETE FROM "system_settings" WHERE "key" IN ('alerts.wayKm','alerts.wayFinished','alerts.sheetTime')`);
});

test.afterAll(async () => {
  await row(`DELETE FROM "telegram_links" WHERE "chatId" = ANY($1)`, [[String(CHAT), String(DRIVER)]]);
  await row(`UPDATE "programmes" SET "workId" = NULL WHERE "workId" = $1::uuid`, [road]);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE $1`, [`%E2E Sheet ${tag}%`]);
  await row(`UPDATE "works" SET "removedAt" = now() WHERE "id" = $1::uuid`, [road]);
  await row(`UPDATE "people" SET "active" = false, "daySheet" = false WHERE "id" = $1::uuid`, [driver]);
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "key" = ANY($1) AND "state" = 'open'`, [[`onTheWay:${day}`, `daySheet:${day}`]]);
  await row(`DELETE FROM "system_settings" WHERE "key" = 'alerts.sheetTime'`);
  if (wasTime) await row(`INSERT INTO "system_settings" ("key","value","updatedAt") VALUES ('alerts.sheetTime', $1, now())`, [wasTime]);
});

test("settings: the time and the people; then the whole day goes out once, and is answered on asking", async ({ browser }) => {
  test.setTimeout(400_000);
  const ga = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(ga);
  await putBot(ga, TOKEN);

  // Before the driver is ticked nothing is told to them.
  work([{ do: "updates", list: [says(DRIVER, "schedule")] }]);
  expect(texts(DRIVER).at(-1)).toContain("Please ask the office");

  await ga.goto("/settings/alerts");
  const form = ga.locator("form:visible").filter({ hasText: "Also to these people" });
  await form.locator("#sheetTime").fill("6:30 AM");
  await form.getByLabel(name("driver")).check();
  await form.getByRole("button", { name: "Save" }).dblclick();
  await expect.poll(async () => (await row(`SELECT "daySheet" FROM "people" WHERE "id" = $1::uuid`, [driver]))[0].daySheet).toBe(true);
  expect((await row(`SELECT "value" FROM "system_settings" WHERE "key" = 'alerts.sheetTime'`))[0].value).toBe("06:30");
  clean();

  await round("06:20");
  expect(texts(CHAT).filter((t) => t.includes("Today's schedule"))).toHaveLength(0);
  await round("06:31");
  work([{ do: "jobs", at: at("06:32") }]);
  const mine = texts(CHAT).filter((t) => t.includes("Today's schedule"));
  expect(mine).toHaveLength(1);
  for (const x of ["10:00 AM", name("first"), "5:00 PM", name("last"), "8:30 PM · Private programme"]) expect(mine[0]).toContain(x);
  expect(mine[0]).not.toContain(name("secret"));
  const his = texts(DRIVER).filter((t) => t.includes("Today's schedule"));
  expect(his).toHaveLength(1);
  expect(his[0]).toContain(name("last"));
  expect(his[0]).not.toContain("8:30 PM");

  // "schedule": which one? Then a date in the shown form.
  work([{ do: "updates", list: [says(CHAT, "Schedule")] }]);
  const ask = sent(CHAT).at(-1)!;
  expect(buttons(ask).map((b) => b.text)).toEqual(["Today", "This month", "A date"]);
  work([{ do: "updates", list: [taps(CHAT, buttons(ask)[0].callback_data!, ask)] }]);
  expect(texts(CHAT).at(-1)).toContain(dmy(ist(0)));
  work([{ do: "updates", list: [taps(CHAT, buttons(ask)[1].callback_data!, ask)] }]);
  expect(texts(CHAT).some((t) => t.includes(`Schedule of ${ist(0).slice(5, 7)}/${ist(0).slice(0, 4)}`))).toBe(true);
  work([{ do: "updates", list: [taps(CHAT, buttons(ask)[2].callback_data!, ask)] }]);
  expect(texts(CHAT).at(-1)).toContain("25/12/2026");
  work([{ do: "updates", list: [says(CHAT, "31/02/2027")] }]);
  expect(texts(CHAT).at(-1)).toContain("could not read that date");
  work([{ do: "updates", list: [says(CHAT, dmy(day))] }]);
  expect(texts(CHAT).at(-1)).toContain(name("first"));
  expect(texts(CHAT).at(-1)).not.toContain(name("secret"));
  // The driver may read today only, by words and by a button that was never sent to them.
  work([{ do: "updates", list: [says(DRIVER, dmy(day))] }]);
  expect(texts(DRIVER).at(-1)).toContain("only today's");
  const before = texts(DRIVER).length;
  work([{ do: "updates", list: [taps(DRIVER, "d:month", ask)] }]);
  expect(texts(DRIVER)).toHaveLength(before);
  // Somebody nobody knows gets nothing of it.
  work([{ do: "updates", list: [says(CHAT + 7, "schedule"), taps(CHAT + 7, "d:month", ask)] }]);
  expect(texts(CHAT + 7).every((t) => !t.includes("Schedule of") && !t.includes("Which schedule"))).toBe(true);
});

test("a work on the way: asked, the time between two programmes offered, and added once", async ({ browser }) => {
  test.setTimeout(400_000);
  await round("08:01");
  const m = sent(CHAT).filter((x) => String(x.text).includes(name("road"))).at(-1)!;
  expect(String(m.text)).toContain("there is time to stop. Shall we?");
  // One tap adds it at the time shown; "another time" offers the free times, as before.
  expect(buttons(m).some((b) => /Add it at /.test(b.text))).toBe(true);
  const add = buttons(m).find((b) => /:A[0-9a-f]{8}$/.test(b.callback_data ?? ""))!;
  work([{ do: "updates", list: [taps(CHAT, add.callback_data!, m)] }]);
  const offer = sent(CHAT).at(-1)!;
  expect(String(offer.text)).toContain(`after “${name("first")}”, before “${name("last")}”`);
  expect(String(offer.text)).not.toContain("secret");
  const first = buttons(offer)[0];
  // Somebody else's chat cannot press it; two taps at once add it once.
  work([{ do: "updates", list: [taps(DRIVER, first.callback_data!, offer)] }]);
  expect(await row(`SELECT 1 FROM "programmes" WHERE "workId" = $1::uuid`, [road])).toHaveLength(0);
  work([{ do: "updates", together: true, list: [taps(CHAT, first.callback_data!, offer), taps(CHAT, first.callback_data!, offer)] }]);
  const made = await row(`SELECT p."id", p."title", l."name" AS "place" FROM "programmes" p JOIN "places" l ON l."id" = p."placeId" WHERE p."workId" = $1::uuid`, [road]);
  expect(made).toHaveLength(1);
  expect(made[0].title).toBe(`Visit: ${name("road")}`);
  expect(made[0].place).toBe(name("junction"));
  expect(texts(CHAT).at(-1)).toContain("Added to the day's programmes");
  // Nothing is left to ask: the question ends.
  work([{ do: "jobs", at: at("08:05") }]);
  expect((await row(`SELECT "state" FROM "alerts" WHERE "key" = $1`, [`onTheWay:${day}`]))[0].state).toBe("answered");

  // The same in the app, from the day's page, at a time of one's own.
  await row(`DELETE FROM "programmes" WHERE "id" = $1::uuid`, [made[0].id]);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto(`/calendar/${day}`);
  await page.getByRole("link", { name: `Add to the day: ${name("road")}` }).click();
  await page.waitForURL(/\/programmes\/new\?visit=/);
  const offered = page.locator(".visit-time:visible");
  await expect(offered.first()).toContainText(`After “${name("first")}”`);
  await expect(page.locator("#title:visible")).toHaveValue(`Visit: ${name("road")}`);
  await expect(page.locator("#place:visible")).toHaveValue(name("junction"));
  await page.locator("#start:visible").fill("1:15 PM");
  await page.locator(".prog-form:visible > button[type=submit]").dblclick();
  await page.waitForURL(/\/programmes\/[0-9a-f-]{36}$/);
  const own = await row(`SELECT to_char("startsAt" + interval '330 minutes', 'HH24:MI') AS "at" FROM "programmes" WHERE "workId" = $1::uuid`, [road]);
  expect(own).toEqual([{ at: "13:15" }]);
  // It is on the day now, so the list does not offer it again.
  await page.goto(`/calendar/${day}`);
  await expect(page.getByText(name("last")).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: `Add to the day: ${name("road")}` })).toHaveCount(0);
  clean();
});

test("the member's own login from Settings, and their post in place of “Executive”", async ({ browser }) => {
  test.setTimeout(300_000);
  const had = (await row(`SELECT "id" FROM "user" WHERE "alertLabel" = 'executive'`)).map((x) => x.id);
  await row(`UPDATE "user" SET "alertLabel" = 'none' WHERE "id" = ANY($1)`, [had]);
  const ga = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(ga);
  const user = `e2e_member_${tag}@example.com`;
  try {
    // On their own page (owner, 30 Dec 2026): the name is there already and is not asked again.
    await ga.goto("/settings?tab=office");
    await ga.getByRole("link", { name: /^(MP|MLA) and term/ }).filter({ visible: true }).click();
    await ga.waitForURL(/\/settings\/member$/);
    await expect(ga.locator('input[name="name"]:visible')).toHaveCount(1);
    await ga.locator("#username:visible").fill(user);
    await ga.locator("#password:visible").fill(`Long-${tag}-${randomInt(1e9)}-pass`);
    await ga.getByRole("button", { name: "Add login" }).dblclick();
    await expect.poll(async () => (await row(`SELECT "alertLabel" AS "l" FROM "user" WHERE "username" = $1`, [user]))[0]?.l).toBe("executive");
    expect(await row(`SELECT u."name" = m."name" AS "same" FROM "user" u, "member" m WHERE u."username" = $1`, [user])).toEqual([{ same: true }]);
    await expect(ga.locator(".sys-state:visible")).toContainText(user);
    // Another name for the member is the login's too.
    const was = String((await row(`SELECT "name" FROM "member"`))[0].name);
    for (const n of [name("renamed"), was]) {
      await ga.goto("/settings/member");
      await ga.getByLabel("Name", { exact: true }).fill(n);
      await ga.getByRole("button", { name: "Save", exact: true }).first().click();
      await ga.waitForURL(/tab=office/);
      expect(await row(`SELECT "name" FROM "user" WHERE "username" = $1`, [user])).toEqual([{ name: n }]);
    }
    clean();
    // Everybody else neither sees the row nor the form.
    const one = await signedInPage(browser, "one");
    await one.goto("/settings?tab=office");
    await expect(one.getByRole("link", { name: /^(MP|MLA) and term/ }).filter({ visible: true })).toBeVisible();
    await one.goto("/settings/member");
    await expect(one.locator("#name:visible")).toBeVisible();
    await expect(one.getByText(user)).toHaveCount(0);
    await expect(one.locator("#username")).toHaveCount(0);
    await one.goto("/profile");
    await expect(one.getByRole("tab", { name: /^(MP|MLA)$/ }).or(one.getByRole("link", { name: /^(MP|MLA)$/ })).filter({ visible: true }).first()).toBeVisible();
    await expect(one.getByText(/Executive(?! Suite)/)).toHaveCount(0);
  } finally {
    await row(`UPDATE "people" SET "active" = false WHERE "userId" = (SELECT "id" FROM "user" WHERE "username" = $1)`, [user]);
    await row(`UPDATE "user" SET "active" = false, "alertLabel" = 'none' WHERE "username" = $1`, [user]);
    await row(`UPDATE "user" SET "alertLabel" = 'executive' WHERE "id" = ANY($1)`, [had]);
  }
});
