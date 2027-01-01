import { expect, request, test, type Page } from "@playwright/test";
import { actionIds, login, noConsoleErrors, query, signedInPage } from "./helpers";

// The mascot on the dashboard (owner, 30 Dec 2026): it does and says what is marked, each login
// switches it on or off for itself, and only the Global Admin decides who may have it.
test.describe.configure({ mode: "serial" });

const MARK = "E2E T41 ";
const user = (who: "ga" | "one" | "two") => login(who).username;
const row = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => query<T>(sql, p);
const state = async (who: "ga" | "one" | "two") => (await row<{ mascot: boolean; mascotAllowed: boolean; homeView: string }>(`SELECT "mascot", "mascotAllowed", "homeView" FROM "user" WHERE "username" = $1`, [user(who)]))[0];
const stage = (page: Page) => page.locator(".mascot:visible");
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const add = async (x: string, from: number, to: number, kind = "official") =>
  (await row<{ id: string }>(`INSERT INTO "programmes" ("id","title","kind","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, $4, (now() AT TIME ZONE 'UTC') + $2 * interval '1 minute', (now() AT TIME ZONE 'UTC') + $3 * interval '1 minute', now()) RETURNING "id"`, [MARK + x, from, to, kind]))[0].id;

let others: { id: string; status: string }[] = [];
let legs: { id: string }[] = [];
const TODAY = (c: string) => `${c} + interval '330 minutes' >= date_trunc('day', (now() AT TIME ZONE 'UTC') + interval '330 minutes') AND ${c} + interval '330 minutes' < date_trunc('day', (now() AT TIME ZONE 'UTC') + interval '330 minutes') + interval '1 day'`;

test.beforeAll(async () => {
  // Nothing else of today; the rows are put back.
  others = await row(`SELECT "id", "status" FROM "programmes" WHERE "status" IN ('planned', 'attended') AND ${TODAY(`"startsAt"`)}`);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = ANY($1::uuid[])`, [others.map((o) => o.id)]);
  legs = await row(`UPDATE "trip_legs" SET "cancelledAt" = now() WHERE "cancelledAt" IS NULL AND (${TODAY(`"departsAt"`)} OR ${TODAY(`"arrivesAt"`)} OR "departsAt" BETWEEN (now() AT TIME ZONE 'UTC') AND (now() AT TIME ZONE 'UTC') + interval '1 day') RETURNING "id"`);
  await row(`UPDATE "user" SET "homeView" = 'dashboard', "mascot" = true, "mascotAllowed" = true WHERE "username" = ANY($1)`, [[user("ga"), user("one"), user("two")]]);
});
test.afterAll(async () => {
  await row(`DELETE FROM "programmes" WHERE "title" LIKE $1`, [`${MARK}%`]);
  for (const o of others) await row(`UPDATE "programmes" SET "status" = $2 WHERE "id" = $1::uuid`, [o.id, o.status]);
  await row(`UPDATE "trip_legs" SET "cancelledAt" = NULL WHERE "id" = ANY($1::uuid[])`, [legs.map((l) => l.id)]);
  await row(`UPDATE "user" SET "homeView" = 'today', "mascot" = true, "mascotAllowed" = false WHERE "username" = ANY($1)`, [[user("ga"), user("one"), user("two")]]);
});
const clear = () => row(`DELETE FROM "programmes" WHERE "title" LIKE $1`, [`${MARK}%`]);

test("it does what is marked: on now, on the way, a break, a quiet visit; and it answers a tap", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });

  const p = await add("Library day", -2, 40);
  await page.goto("/");
  await expect(stage(page)).toHaveAttribute("data-scene", "conf");
  await expect(stage(page).locator(".sr-only")).toContainText(`On now: “${MARK}Library day”`);
  await expect(stage(page).locator(".mascot-art svg")).toHaveCount(1);
  expect(await fits(page)).toBe(true);
  // A tap: an answer in the bubble, and it is written word by word.
  await stage(page).getByRole("button", { name: "Chemban" }).click();
  await expect(stage(page).locator(".mascot-say")).toHaveText("Lal Salam!");
  await stage(page).getByRole("button", { name: "Chemban" }).click();
  await expect(stage(page).locator(".mascot-say")).toHaveText("Greetings!");

  // On the way, with a break.
  await row(`UPDATE "programmes" SET "startsAt" = (now() AT TIME ZONE 'UTC') + interval '20 minutes', "endsAt" = (now() AT TIME ZONE 'UTC') + interval '50 minutes' WHERE "id" = $1::uuid`, [p]);
  await row(`INSERT INTO "trips" ("id","programmeId","departedAt","ownMinutes","updatedAt") VALUES (gen_random_uuid(), $1::uuid, now() AT TIME ZONE 'UTC', 10, now())`, [p]);
  await page.goto("/");
  await expect(stage(page)).toHaveAttribute("data-scene", "drive");
  await expect(stage(page).locator(".sr-only")).toContainText("Right on time!");
  await row(`UPDATE "trips" SET "ownMinutes" = 60 WHERE "programmeId" = $1::uuid`, [p]);
  await page.goto("/");
  await expect(stage(page).locator(".sr-only")).toContainText(/\d+ min late!/);
  await row(`UPDATE "trips" SET "breakTaken" = 15, "breakUntil" = (now() AT TIME ZONE 'UTC') + interval '15 minutes', "breakNow" = 'tea' WHERE "programmeId" = $1::uuid`, [p]);
  await page.goto("/");
  await expect(stage(page)).toHaveAttribute("data-scene", "tea");

  // A death: no jokes, nothing to tap.
  await clear();
  await add("Condolence visit", -2, 30);
  await page.goto("/");
  await expect(stage(page)).toHaveAttribute("data-scene", "calm");
  await expect(stage(page).getByRole("button", { name: "Chemban" })).toHaveCount(0);

  // A private one the reader may not see: no word and no picture of it.
  await clear();
  await add("Secret dinner", -2, 30, "private");
  await page.goto("/");
  await expect(stage(page)).toHaveAttribute("data-scene", "office");
  expect(await page.content()).not.toContain("Secret dinner");

  for (const [w, h] of [[820, 1180], [1280, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/");
    await expect(stage(page).locator(".mascot-art svg")).toHaveCount(1);
    expect(await fits(page), String(w)).toBe(true);
  }
  // "Reduce motion": it stands still and still tells everything.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(stage(page).locator(".mascot-art svg")).toHaveCount(1);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
  clean();
  await clear();
});

test("it speaks to each one of what is theirs to do, and calls the member by the office's own word", async ({ browser }) => {
  test.setTimeout(240_000);
  const member = (await row<{ name: string; honorific: string }>(`SELECT "name", "honorific" FROM "member" WHERE "id" = 1`))[0];
  const one = (await row<{ id: string; name: string; alertLabel: string }>(`SELECT "id", "name", "alertLabel" FROM "user" WHERE "username" = $1`, [user("one")]))[0];
  const taken = await row<{ id: string }>(`SELECT "id" FROM "people" WHERE "userId" = $1`, [one.id]);
  let person = "";
  let leg = "";
  try {
    await row(`UPDATE "people" SET "userId" = NULL WHERE "userId" = $1`, [one.id]);
    person = (await row<{ id: string }>(`INSERT INTO "people" ("id","name","role","userId","updatedAt") VALUES (gen_random_uuid(), $1, 'driver', $2, now()) RETURNING "id"`, [`${MARK}Chithu`, one.id]))[0].id;
    const page = await signedInPage(browser, "one");
    const clean = noConsoleErrors(page);
    // The word, typed in the form of the member.
    await page.goto("/settings/member");
    await page.getByLabel("How messages address them").selectOption("own");
    await page.getByLabel("In Malayalam").fill("<b>");
    await page.getByRole("button", { name: "Save", exact: true }).first().click();
    await expect(page.locator(".form-answer.is-error:visible")).toContainText("letters only");
    await page.getByLabel("In Malayalam").fill("സഖാവ്");
    await page.getByLabel("In English").fill("Comrade");
    await page.getByRole("button", { name: "Save", exact: true }).first().click();
    await expect.poll(async () => (await row(`SELECT "honorific" FROM "member" WHERE "id" = 1`))[0].honorific).toBe("own:സഖാവ്|Comrade");
    await page.goto("/settings/member");
    await expect(page.getByLabel("In English")).toHaveValue("Comrade");

    // Late to leave, read by the driver of the trip, by who goes along, and by somebody at a desk.
    await row(`UPDATE "member" SET "name" = 'K. Manoj Kumar' WHERE "id" = 1`);
    await row(`UPDATE "people" SET "name" = 'Chithu ${MARK.trim()}' WHERE "id" = $1::uuid`, [person]);
    const p = await add("Library day", 30, 90);
    await row(`INSERT INTO "trips" ("id","programmeId","driverId","ownMinutes","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 45, now())`, [p, person]);
    const said = stage(page).locator(".sr-only");
    await page.goto("/");
    await expect(stage(page)).toHaveAttribute("data-scene", "late");
    await expect(said).toContainText(/Hello Chithu! Comrade Manoj is \d+ min late to leave!/);
    await expect(said).toContainText(`“${MARK}Library day”`);
    await expect(said).toContainText("Bring the car round and remind Comrade!");
    await row(`UPDATE "trips" SET "driverId" = NULL WHERE "programmeId" = $1::uuid`, [p]);
    await row(`INSERT INTO "trip_people" ("tripId","personId") SELECT "id", $2::uuid FROM "trips" WHERE "programmeId" = $1::uuid`, [p, person]);
    await page.goto("/");
    await expect(said).toContainText("Remind Comrade, and let us go!");
    await row(`DELETE FROM "trip_people" WHERE "personId" = $1::uuid`, [person]);
    await row(`UPDATE "people" SET "role" = 'staff' WHERE "id" = $1::uuid`, [person]);
    await page.goto("/");
    await expect(said).toContainText("Call Comrade and remind them.");
    // The member's own login: spoken to, not about.
    await row(`UPDATE "user" SET "alertLabel" = 'executive' WHERE "id" = $1`, [one.id]);
    await page.goto("/");
    await expect(said).toContainText("Comrade, we were to leave at");
    await expect(said).not.toContainText("Manoj");
    await row(`UPDATE "user" SET "alertLabel" = $2 WHERE "id" = $1`, [one.id, one.alertLabel]);

    // A flight: the places of the ticket, for each their own part.
    await clear();
    const q = await add("Review", 300, 360);
    await row(`INSERT INTO "trips" ("id","programmeId","updatedAt") VALUES (gen_random_uuid(), $1::uuid, now())`, [q]);
    leg = (await row<{ id: string }>(`INSERT INTO "trip_legs" ("id","tripId","position","mode","fromText","toText","departsAt","arrivesAt","boardedAt","updatedAt") SELECT gen_random_uuid(), "id", 1, 'flight', 'Kochi', 'Delhi', (now() AT TIME ZONE 'UTC') - interval '30 minutes', (now() AT TIME ZONE 'UTC') + interval '90 minutes', (now() AT TIME ZONE 'UTC') - interval '35 minutes', now() FROM "trips" WHERE "programmeId" = $1::uuid RETURNING "id"`, [q]))[0].id;
    await page.goto("/");
    await expect(stage(page)).toHaveAttribute("data-scene", "fly");
    await expect(said).toContainText("Comrade Manoj is on the flight. Kochi → Delhi Comrade reaches Delhi at");
    await row(`UPDATE "trip_legs" SET "pickupPersonId" = $2::uuid WHERE "id" = $1::uuid`, [leg, person]);
    await page.goto("/");
    await expect(said).toContainText("You fetch Comrade in Delhi.");

    // Nothing today: a joke, and it asks after them.
    await row(`DELETE FROM "trip_legs" WHERE "id" = $1::uuid`, [leg]);
    await clear();
    await page.goto("/");
    await expect(said).toContainText(/No programme today|Good night/);
    clean();
  } finally {
    if (leg) await row(`DELETE FROM "trip_legs" WHERE "id" = $1::uuid`, [leg]);
    await clear();
    if (person) await row(`DELETE FROM "people" WHERE "id" = $1::uuid`, [person]);
    for (const x of taken) await row(`UPDATE "people" SET "userId" = $2 WHERE "id" = $1::uuid`, [x.id, one.id]);
    await row(`UPDATE "user" SET "alertLabel" = $2 WHERE "id" = $1`, [one.id, one.alertLabel]);
    await row(`UPDATE "member" SET "name" = $1, "honorific" = $2 WHERE "id" = 1`, [member.name, member.honorific]);
  }
});

test("its voice is a recording of this site, only once somebody switched it on", async ({ browser }) => {
  test.setTimeout(120_000);
  await clear();
  // Something comes later: with nothing ahead it sleeps between midnight and five, and says one line only.
  await add("Library day", 200, 260);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const asked: { url: string; status: number; type: string }[] = [];
  page.on("response", (r) => void (r.url().includes("/voice/") && asked.push({ url: r.url(), status: r.status(), type: r.headers()["content-type"] ?? "" })));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  // No button for it on the picture (owner, 1 Jan 2027): the choice stands in Settings.
  await expect(stage(page).getByRole("button")).toHaveCount(1);
  await expect(stage(page).locator(".mascot-say i[data-on]").first()).toBeVisible();
  expect(asked).toEqual([]);
  // Nothing is given to the voice of the phone, which may send the words away.
  await page.evaluate(() => { window.speechSynthesis.speak = () => { throw new Error("the phone's own voice"); }; });
  const choice = async (name: string) => {
    await page.goto("/settings");
    const pick = page.getByRole("group", { name: "Chemban's voice" });
    await expect(pick.getByRole("button", { name: name === "Sound on" ? "No sound" : "Sound on" })).toHaveAttribute("aria-pressed", "true");
    await pick.getByRole("button", { name }).click();
    await expect(pick.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
  };
  await choice("Sound on");
  // It says a word there at once.
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  asked.length = 0;
  await page.locator(".main-nav").getByRole("link").first().click();
  await expect(stage(page)).toBeVisible();
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  const own = new URL(page.url()).origin;
  for (const a of asked) expect([a.url.startsWith(`${own}/voice/`), [200, 206].includes(a.status), a.type]).toEqual([true, true, "audio/mpeg"]);
  // The next lines follow, each with its own recording.
  await expect.poll(() => new Set(asked.map((a) => a.url)).size, { timeout: 30_000 }).toBeGreaterThan(1);
  // Off: silent again, and the words go on.
  await choice("No sound");
  await page.locator(".main-nav").getByRole("link").first().click();
  await expect(stage(page)).toBeVisible();
  const n = asked.length;
  await stage(page).getByRole("button", { name: "Chemban" }).click();
  await page.waitForTimeout(1500);
  expect(asked.length).toBe(n);
  clean();
});

test("it says what matters first, is silent for long, and tells the rest only to somebody who stays", async ({ browser }) => {
  const minute = Math.floor((Date.now() / 60_000 + 330) % 1440);
  test.skip(minute > 1220, "too close to midnight for a programme later today");
  test.setTimeout(240_000);
  await clear();
  await add("Library day", 200, 210);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.install();
  await page.goto("/");
  const box = stage(page);
  await expect(box.locator(".mascot-art svg")).toHaveCount(1);
  const told: { at: number; text: string }[] = [];
  let silent = 0;
  let farLeft = 0;
  for (let s = 0; s < 330; s += 1) {
    await page.clock.runFor(1000);
    const now = await box.evaluate((el) => ({ text: el.querySelector(".mascot-say")?.textContent ?? "", x: Number(/translate\((-?[\d.]+)/.exec(el.querySelector('[data-k="root"]')?.getAttribute("transform") ?? "")?.[1] ?? 0) }));
    if (!now.text) silent += 1;
    else if (told.at(-1)?.text !== now.text) told.push({ at: s, text: now.text });
    farLeft = Math.min(farLeft, now.x);
  }
  // First the next programme, then how many; the third one is an aside and comes after three minutes of silence.
  expect(told[0]!.text).toContain("Library day");
  expect(told[1]!.text).toBe("1 programme today.");
  expect(told[1]!.at - told[0]!.at).toBeGreaterThanOrEqual(15);
  expect(told.length).toBeGreaterThan(2);
  expect(told[2]!.at).toBeGreaterThan(190);
  expect(silent).toBeGreaterThan(280);
  // Meanwhile it did not only stand there.
  expect(farLeft).toBeLessThan(-60);
  clean();
  await clear();
});

test("back after a while it says how things stand now, and a line broken off by a tap is said after the answer", async ({ browser }) => {
  const minute = Math.floor((Date.now() / 60_000 + 330) % 1440);
  test.skip(minute > 1220, "too close to midnight for a programme later today");
  test.setTimeout(120_000);
  await clear();
  const id = await add("Library day", 200, 210);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.clock.install();
  await page.goto("/");
  const say = stage(page).locator(".mascot-say");
  await expect(stage(page).locator(".mascot-art svg")).toHaveCount(1);
  await expect(say).toContainText("Library day");
  await stage(page).getByRole("button", { name: "Chemban" }).click();
  await expect(say).not.toContainText("Library day");
  await page.clock.runFor(8000);
  await expect(say).toContainText("Library day");

  // The screen goes off; meanwhile the programme is another one.
  const screen = (off: boolean) =>
    page.evaluate((x) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => x });
      document.dispatchEvent(new Event("visibilitychange"));
    }, off);
  await screen(true);
  await row(`UPDATE "programmes" SET "title" = $2 WHERE "id" = $1::uuid`, [id, `${MARK}School day`]);
  await page.clock.fastForward(11 * 60_000);
  // Every word it writes from now on is kept.
  await page.evaluate(() => {
    const w = window as unknown as { told: string[] };
    w.told = [];
    new MutationObserver(() => document.querySelectorAll(".mascot-say").forEach((e) => w.told.push(e.textContent ?? ""))).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  // From here on the clock goes by itself: the page is asked for anew, and the server takes its time.
  await page.clock.resume();
  await screen(false);
  await expect(say).toContainText("School day", { timeout: 30_000 });
  const told = await page.evaluate(() => (window as unknown as { told: string[] }).told);
  expect(told.filter((x) => x.includes("Library"))).toEqual([]);
  clean();
  await clear();
});

test("only in an emergency it comes on another page too, once, and never with what a login may not see", async ({ browser }) => {
  const minute = Math.floor((Date.now() / 60_000 + 330) % 1440);
  test.skip(minute > 1330 || minute < 60, "too close to midnight for a programme of today");
  test.setTimeout(240_000);
  await clear();
  const p = await add("Library day", 30, 90);
  const trip = (own: number) => row(`INSERT INTO "trips" ("id","programmeId","ownMinutes","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, now()) ON CONFLICT ("programmeId") DO UPDATE SET "ownMinutes" = $2`, [p, own]);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  const card = page.locator(".mascot-urgent");
  const asked = () => page.waitForResponse((r) => r.url().endsWith("/api/mascot"));
  const open = async (to: string) => {
    const a = asked();
    await page.goto(to);
    await (await a).finished();
  };
  // Nothing late: nothing comes.
  await trip(5);
  await open("/calendar");
  await page.waitForTimeout(800);
  await expect(card).toHaveCount(0);
  // Late to leave, by less than half an hour (the spare minutes before the start count too).
  await trip(30);
  await open("/calendar");
  await expect(card).toBeVisible();
  await expect(card.locator(".mascot")).toHaveAttribute("data-scene", "late");
  await expect(card.locator(".sr-only")).toContainText(/\d+ min late to leave!/);
  await expect(card.locator(".mascot-art svg")).toHaveCount(1);
  // The words stay, also between two lines.
  for (let n = 0; n < 12; n += 1) {
    await expect(card.locator(".mascot-say")).not.toBeEmpty({ timeout: 1000 });
    await page.waitForTimeout(700);
  }
  expect(await fits(page)).toBe(true);
  await card.getByRole("link", { name: "Open" }).click();
  await page.waitForURL(new RegExp(`/programmes/${p}`));
  await expect(card).toHaveCount(0);
  // Once for the same matter.
  await open("/fund");
  await page.waitForTimeout(800);
  await expect(card).toHaveCount(0);
  // Much later: once more. It goes along to the next page, and can be sent away.
  await trip(75);
  await open("/programmes");
  await expect(card).toBeVisible();
  await page.getByRole("link", { name: new RegExp(`${MARK}Library day`) }).first().click({ position: { x: 20, y: 20 }, force: true });
  await page.waitForURL(new RegExp(`/programmes/${p}`));
  await expect(card).toHaveCount(1);
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toHaveCount(0);

  // Nor does it stand on the page it was left on.
  await page.goBack();
  await page.waitForURL(/\/programmes$/);
  await page.waitForTimeout(800);
  await expect(card).toHaveCount(0);
  // By train it is the train that counts, and not the time to leave by road.
  await page.evaluate(() => localStorage.removeItem("es.mascot.told"));
  const train = (await row<{ id: string }>(`INSERT INTO "trip_legs" ("id","tripId","position","mode","fromText","toText","departsAt","arrivesAt","updatedAt") SELECT gen_random_uuid(), "id", 1, 'train', 'Kollam', 'Kochi', (now() AT TIME ZONE 'UTC') + interval '10 minutes', (now() AT TIME ZONE 'UTC') + interval '25 minutes', now() FROM "trips" WHERE "programmeId" = $1::uuid RETURNING "id"`, [p]))[0].id;
  const byTrain = (await (await page.request.get("/api/mascot")).json()).urgent as { key: string } | null;
  expect(byTrain?.key ?? "leg:").toMatch(/^leg:/);
  await row(`DELETE FROM "trip_legs" WHERE "id" = $1::uuid`, [train]);

  // On the dashboard the mascot stands there already.
  await page.evaluate(() => localStorage.removeItem("es.mascot.told"));
  await open("/");
  await page.waitForTimeout(800);
  await expect(card).toHaveCount(0);

  // A private one: not a word to a login that may not see it, neither on the page nor in the answer.
  await row(`UPDATE "programmes" SET "kind" = 'private' WHERE "id" = $1::uuid`, [p]);
  await page.evaluate(() => localStorage.removeItem("es.mascot.told"));
  expect(await (await page.request.get("/api/mascot")).json()).toEqual({ urgent: null });
  // Hidden by the login itself, or not allowed: nothing is asked, and nothing is told.
  await row(`UPDATE "programmes" SET "kind" = 'official' WHERE "id" = $1::uuid`, [p]);
  expect((await (await page.request.get("/api/mascot")).json()).urgent.key).toMatch(new RegExp(`^leave:${p}:\\d+:1$`));
  await row(`UPDATE "user" SET "mascotAllowed" = false WHERE "username" = $1`, [user("one")]);
  expect(await (await page.request.get("/api/mascot")).json()).toEqual({ urgent: null });
  await row(`UPDATE "user" SET "mascotAllowed" = true WHERE "username" = $1`, [user("one")]);
  const visitor = await request.newContext({ baseURL: process.env.E2E_BASE_URL });
  expect((await visitor.get("/api/mascot")).status()).toBe(401);
  await visitor.dispose();
  clean();
  await clear();
});

test("each login hides it for itself; nobody else's changes", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto("/settings");
  const pick = page.getByRole("group", { name: "Chemban on the dashboard" });
  await expect(pick.getByRole("button", { name: "Show" })).toHaveAttribute("aria-pressed", "true");
  await pick.getByRole("button", { name: "Hide" }).click();
  await expect(pick.getByRole("button", { name: "Hide" })).toHaveAttribute("aria-pressed", "true");
  expect([(await state("one")).mascot, (await state("two")).mascot]).toEqual([false, true]);
  await page.goto("/");
  await expect(page.locator(".dash-hero:visible")).toBeVisible();
  await expect(page.locator(".mascot")).toHaveCount(0);
  // Without it the dashboard is the one of before: the sky, and everything in its old order.
  await expect(page.locator(".dash-sky:visible")).toHaveCount(1);
  await expect(page.locator(".dash[data-mascot]")).toHaveCount(0);
  const order = (within: string) => page.locator(within).evaluate((el) => [...el.querySelectorAll("h2, h3")].map((h) => h.textContent));
  // "Your account" (update 12) stands there while something of the login is still to do, as it always did.
  expect((await order(".dash:visible .dash-now")).filter((h) => h !== "Your account")).toEqual(["The next seven days"]);
  expect(await order(".dash:visible .dash-money")).toHaveLength(3);
  clean();
});

test("the Global Admin decides who may have it; an office login neither sees nor changes that", async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  await row(`UPDATE "user" SET "mascot" = true WHERE "username" = $1`, [user("one")]);
  const name = async (who: "one" | "two") => (await row<{ name: string }>(`SELECT "name" FROM "user" WHERE "username" = $1`, [user(who)]))[0].name;
  const ga = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(ga);
  await ga.goto("/settings/mascot");
  const tick = async (who: "one" | "two") => ga.locator(`input[name="login"][value="${(await row<{ id: string }>(`SELECT "id" FROM "user" WHERE "username" = $1`, [user(who)]))[0].id}"]`);
  await (await tick("two")).uncheck();
  const [req] = await Promise.all([ga.waitForRequest((q) => q.method() === "POST" && !!q.headers()["next-action"]), ga.getByRole("button", { name: "Save", exact: true }).click()]);
  await expect(ga.getByText("Saved.")).toBeVisible();
  expect([(await state("one")).mascotAllowed, (await state("two")).mascotAllowed]).toEqual([true, false]);
  const log = await row<{ summary: string }>(`SELECT "summary" FROM "audit_logs" WHERE "action" = 'mascot.logins' ORDER BY "createdAt" DESC LIMIT 2`);
  expect(log[0].summary).toBe(`${await name("two")}: mascot on the dashboard: no`);
  expect(log[1]?.summary ?? "").not.toContain(await name("one"));
  clean();

  // A new login starts without it: only the Global Admin gives it.
  expect((await row<{ d: string }>(`SELECT column_default AS d FROM information_schema.columns WHERE table_name = 'user' AND column_name = 'mascotAllowed'`))[0].d).toBe("false");
  // Not allowed: no mascot, no choice under Settings, and no hint of one.
  const two = await signedInPage(browser, "two");
  await two.goto("/");
  await expect(two.locator(".dash-hero:visible")).toBeVisible();
  await expect(two.locator(".mascot")).toHaveCount(0);
  await two.goto("/settings");
  await expect(two.getByRole("group", { name: "Open the app with" })).toBeVisible();
  await expect(two.getByRole("group", { name: "Chemban on the dashboard" })).toHaveCount(0);
  await two.goto("/settings/mascot");
  await expect(two.locator('input[name="login"]')).toHaveCount(0);
  expect(await two.content()).not.toContain("Who has Chemban");
  await two.goto("/settings?tab=admin");
  await expect(two.getByRole("link", { name: /Who has Chemban/ })).toHaveCount(0);

  // The action itself refuses an office login, whatever it sends.
  const id = (await row<{ id: string }>(`SELECT "id" FROM "user" WHERE "username" = $1`, [user("two")]))[0].id;
  const sent = req.postDataBuffer()!.toString("latin1");
  const form = /name="0"\r\n\r\n([\s\S]*?)\r\n--/.exec(sent)![1];
  const prefix = /name="([^"]*)shown"/.exec(sent)![1];
  const ids = actionIds(process.env.NEXT_DIST_DIR ?? ".next-e2e");
  const post = async (page: Page | null, action: string, fields: Record<string, string> | null, root: string) => {
    expect(ids.has(action), action).toBe(true);
    const body = fields ? new FormData() : null;
    for (const [k, v] of Object.entries(fields ?? {})) body!.append(prefix + k, v);
    body?.append("0", root);
    const ctx = page ? page.context().request : await request.newContext({ baseURL: baseURL! });
    const headers = { "next-action": ids.get(action)!, origin: baseURL!, accept: "text/x-component" };
    const r = await ctx.post("/settings", body ? { headers, multipart: body, maxRedirects: 0 } : { headers: { ...headers, "content-type": "text/plain;charset=UTF-8" }, data: root, maxRedirects: 0 });
    // Nobody signed in: saveMascot ends with "session ended", as saveHomeView does.
    if (page) expect(r.status(), action).toBeLessThan(500);
    else expect(r.ok() && /"ok":true|:true\s*$/m.test(await r.text()), action).toBe(false);
    return r.text();
  };
  for (const who of [two, null]) {
    expect(await post(who, "saveMascotLogins", { shown: `${id}:0`, login: id }, form)).not.toMatch(/"ok":true/);
    // Not theirs to switch on, and nobody signed in may switch anything.
    await post(who, "saveMascot", null, "[true]");
  }
  await post(await signedInPage(browser, "one"), "saveMascot", null, '["x"]');
  expect((await state("one")).mascot).toBe(true);
  expect((await state("two")).mascotAllowed).toBe(false);
});
