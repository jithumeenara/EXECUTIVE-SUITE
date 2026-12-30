import { randomInt } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { noConsoleErrors, putBot, query, signedInPage } from "./helpers";
import { clearSent, sent, work } from "./telegram";

// The owner's wishes of 27 Dec 2026: one office leader, chosen by the Global Admin only, and a word after
// "arrived" through the worker. Telegram is played: no real chat is ever written to.

const tag = Math.random().toString(36).slice(2, 8);
const name = (x: string) => `E2E T34 ${x} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[] = []) => String((await row(sql, p))[0].id);
const CHAT = randomInt(1_000_000, 9_000_000) * 1000 + 7;
const TOKEN = `123456789:${"A".repeat(35)}`;
let anu = "";
let biju = "";
let before: string[] = [];

const leaders = async () => (await row(`SELECT "name" FROM "people" WHERE "officeLeader"`)).map((r) => r.name);
const tick = (page: Page) => page.getByRole("checkbox", { name: /^Office leader/ });
const save = (page: Page) => page.getByRole("button", { name: "Save", exact: true }).first().dblclick();
/** Fields put into the form by hand, as somebody could who has no such tick. */
const forge = (page: Page, fields: Record<string, string>) =>
  page.evaluate((all) => {
    const form = document.querySelector('input[name="name"]')!.closest("form")!;
    for (const [k, v] of Object.entries(all)) form.append(Object.assign(document.createElement("input"), { type: "hidden", name: k, value: v }));
  }, fields);

test.use({ actionTimeout: 20_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(200_000);
  before = (await row(`UPDATE "people" SET "officeLeader" = false WHERE "officeLeader" RETURNING "id"`)).map((r) => String(r.id));
  const person = (x: string) => id(`INSERT INTO "people" ("id","name","role","locale","updatedAt") VALUES (uuidv7(), $1, 'staff', 'en', now()) RETURNING "id"`, [name(x)]);
  anu = await person("Anu");
  biju = await person("Biju");
  const ga = await signedInPage(browser, "ga");
  if (!(await row(`SELECT 1 FROM "system_settings" WHERE "key" = 'telegram.botToken'`)).length) await putBot(ga, TOKEN);
});

test.afterAll(async () => {
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T34 %'`);
  await row(`DELETE FROM "telegram_links" WHERE "chatId" = $1`, [String(CHAT)]);
  await row(`UPDATE "people" SET "officeLeader" = false, "active" = false WHERE "name" LIKE 'E2E T34 %'`);
  await row(`UPDATE "people" SET "officeLeader" = true WHERE "id" = ANY($1::uuid[])`, [before]);
});

test("one office leader: the Global Admin ticks and replaces; nobody else can, whatever is posted", async ({ browser }) => {
  test.setTimeout(300_000);
  const ga = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(ga);
  await ga.goto(`/settings/people/${anu}`);
  await tick(ga).check();
  await expect(ga.getByText("No login and no Telegram yet")).toBeVisible();
  await save(ga);
  await expect.poll(leaders).toEqual([name("Anu")]);

  await ga.goto(`/settings/people/${biju}`);
  await tick(ga).check();
  await save(ga);
  await expect(ga.getByText("Another person is the office leader.")).toBeVisible();
  expect(await leaders()).toEqual([name("Anu")]);
  await ga.getByRole("checkbox", { name: `Yes, replace ${name("Anu")}` }).check();
  await save(ga);
  await expect.poll(leaders).toEqual([name("Biju")]);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" IN ($1, $2) AND "summary" LIKE '%office leader%'`, [anu, biju])).not.toHaveLength(0);
  await ga.goto("/settings/people");
  await expect(ga.getByRole("link", { name: new RegExp(name("Biju")) })).toContainText("Office leader");
  clean();

  const one = await signedInPage(browser, "one");
  // Takes the post away from the other, and takes it for this one: neither happens.
  for (const [person, fields] of [[anu, { leaderAsked: "1", leader: "1", leaderReplace: biju }], [biju, { leaderAsked: "1" }]] as const) {
    await one.goto(`/settings/people/${person}`);
    await expect(tick(one)).toHaveCount(0);
    await forge(one, fields);
    await one.getByLabel("Name", { exact: true }).fill(`${name(person === anu ? "Anu" : "Biju")} x`);
    await save(one);
    await expect.poll(async () => (await row(`SELECT "name" FROM "people" WHERE "id" = $1::uuid`, [person]))[0].name).toContain(" x");
  }
  expect(await leaders()).toEqual([`${name("Biju")} x`]);
});

test("arrived early: the office leader is told once, by name, two minutes after the tap", async () => {
  test.setTimeout(300_000);
  await row(`UPDATE "people" SET "officeLeader" = false WHERE "officeLeader"`);
  await row(`UPDATE "people" SET "officeLeader" = true, "active" = true WHERE "id" = $1::uuid`, [anu]);
  await row(`INSERT INTO "telegram_links" ("id","personId","chatId","telegramUserId") VALUES (uuidv7(), $1::uuid, $2, $2)`, [anu, String(CHAT)]);
  const p = await id(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","updatedAt") VALUES (uuidv7(), $1, (now() AT TIME ZONE 'UTC') + interval '30 minutes', (now() AT TIME ZONE 'UTC') + interval '90 minutes', now()) RETURNING "id"`, [name("hall")]);
  const mark = new Date();
  await row(`INSERT INTO "trips" ("id","programmeId","arrivedAt","updatedAt") VALUES (uuidv7(), $1::uuid, $2::timestamptz AT TIME ZONE 'UTC', now())`, [p, mark.toISOString()]);
  await row(`INSERT INTO "audit_logs" ("id","actorKind","channel","action","entityType","entityId","summary","after") VALUES (uuidv7(), 'app', 'system', 'trip.arrived', 'programme', $1, 'E2E T34 arrived', jsonb_build_object('at', $2::text))`, [p, mark.toISOString()]);
  clearSent();
  work([{ do: "jobs" }]);
  expect(sent(CHAT)).toHaveLength(0);
  const later = new Date(Date.now() + 3 * 60_000).toISOString();
  work([{ do: "jobs", at: later }, { do: "jobs", at: later }]);
  expect(sent(CHAT)).toHaveLength(1);
  const text = String(sent(CHAT)[0].text);
  expect(text).toContain(name("Anu"));
  expect(text).toContain(name("hall"));
  expect(text).toMatch(/(29|30) min/);
  expect(text).not.toMatch(/\d{10}/);
});
