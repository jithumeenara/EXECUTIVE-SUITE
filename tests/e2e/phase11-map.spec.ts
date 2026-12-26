import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { noConsoleErrors, openKey, query, signedInPage } from "./helpers";

// Phase 11 (REBUILD.md 12): attended programmes appear by themselves, filters, the card, the list
// with missing positions, and no map past Google's free amount. Google is played (fake-map.js).

const tag = Math.random().toString(36).slice(2, 8);
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[] = []) => String((await row(sql, p))[0].id);
const name = (x: string) => `E2E Map ${tag} ${x}`;
const KEY = `AIza${tag}${"m".repeat(29)}`;
const FAKE = readFileSync(join(process.cwd(), "tests", "e2e", "fake-map.js"), "utf8");
// In the open sea, away from the places of other tests.
const LAT = 8.1 + Math.random() * 0.2;
const LNG = 74.6 + Math.random() * 0.2;
/** A year of its own for the counts. */
const YEAR = 2060 + Math.floor(Math.random() * 900);

test.use({ actionTimeout: 20_000 });

async function place(x: string, lat: number | null, lng: number | null) {
  return id(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING "id"`, [name(x), lat, lng]);
}
/** `when`: "now" (on now) or a UTC moment. */
async function programme(x: string, placeId: string, when: string, status = "attended", kind = "official") {
  return id(
    `INSERT INTO "programmes" ("id","title","kind","status","startsAt","endsAt","placeId","updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, ${when === "now" ? `(now() AT TIME ZONE 'UTC') - interval '30 minutes'` : `'${when}'::timestamp`}, ${when === "now" ? `(now() AT TIME ZONE 'UTC') + interval '2 hours'` : `'${when}'::timestamp + interval '1 hour'`}, $4::uuid, now()) RETURNING "id"`,
    [name(x), kind, status, placeId],
  );
}
const frame = (page: Page) => page.frameLocator("iframe.map-frame");
const loads = async () => (await row(`SELECT 1 FROM "reminder_log" WHERE "key" LIKE 'maps:map:%'`)).length;
async function openMap(page: Page) {
  await page.goto("/map");
  // The page streams in: first the frame, then the map in it.
  await expect(page.locator("iframe.map-frame")).toBeAttached();
  await expect(page.locator(".map-wait")).toHaveCount(0);
}
async function google(page: Page) {
  const asked: string[] = [];
  await page.context().route("https://maps.googleapis.com/**", (r) => {
    asked.push(r.request().url());
    return r.fulfill({ contentType: "text/javascript", body: FAKE });
  });
  return asked;
}

test.beforeAll(async () => {
  await row(`UPDATE "system_settings" SET "value" = '', "secret" = false WHERE "key" = 'maps.browserKey'`);
  await row(`UPDATE "system_settings" SET "value" = 'on' WHERE "key" = 'maps.enabled'`);
  await row(`UPDATE "system_settings" SET "value" = '' WHERE "key" = 'maps.dailyLimit'`);
  await row(`DELETE FROM "reminder_log" WHERE "key" LIKE 'maps:map:%'`);
});
test.afterAll(async () => {
  await row(`DELETE FROM "programmes" WHERE "title" LIKE $1`, [`E2E Map ${tag}%`]);
  await row(`UPDATE "system_settings" SET "value" = '', "secret" = false WHERE "key" = 'maps.browserKey'`);
  await row(`DELETE FROM "reminder_log" WHERE "key" LIKE 'maps:map:%'`);
});

test("without a key: the list and why; the Global Admin saves the key; the frame gives it to signed-in pages only", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  await page.goto("/map");
  await expect(page.getByText("The map needs a Google map key.")).toBeVisible();
  await expect(page.locator("iframe.map-frame")).toHaveCount(0);

  const ga = await signedInPage(browser, "ga");
  await ga.goto("/settings/system");
  await openKey(ga, "map");
  await ga.getByLabel("Map key (Maps").fill("too short");
  await ga.getByRole("button", { name: "Save the map key" }).click();
  await expect(ga.getByText("That does not look like a Google API key.")).toBeVisible();
  await ga.getByLabel("Map key (Maps").fill(KEY);
  await ga.getByRole("button", { name: "Save the map key" }).dblclick();
  await expect(ga.getByRole("button", { name: /^Map key ?Added/ })).toBeVisible();
  const [kept] = await row(`SELECT "value", "secret" FROM "system_settings" WHERE "key" = 'maps.browserKey'`);
  expect(kept.secret).toBe(true);
  expect(String(kept.value)).not.toContain(KEY);
  expect(JSON.stringify(await row(`SELECT * FROM "audit_logs" WHERE "entityId" = 'maps.browserKey'`))).not.toContain(KEY);
  expect(await ga.content()).not.toContain(KEY);

  // The key that goes to browsers is never the server's key.
  await openKey(ga, "server");
  await ga.locator("#key-server").fill(KEY);
  await ga.locator("form:has(#key-server) button.btn-pri").click();
  await expect(ga.getByText("The server key and the map key must be two different keys.")).toBeVisible();

  // "Verify Google keys": the map is really tried, and Google's reason is shown when it refuses.
  await google(ga);
  await ga.goto("/settings/system");
  await ga.getByRole("button", { name: "Verify Google keys" }).click();
  const popup = ga.getByRole("alertdialog", { name: "Verify Google keys" });
  await expect(popup.locator("li").filter({ hasText: "Map key: the map" })).toHaveClass("key-ok");
  await expect(popup.locator("li").filter({ hasText: "Server key: places" })).toContainText("Not added yet.");
  await popup.getByRole("button", { name: "OK" }).click();
  await ga.context().unroute("https://maps.googleapis.com/**");
  await ga.context().route("https://maps.googleapis.com/**", (r) => r.fulfill({ contentType: "text/javascript", body: `console.error("Google Maps JavaScript API error: RefererNotAllowedMapError\\nhttps://developers.google.com/maps"); window.gm_authFailure();` }));
  await ga.getByRole("button", { name: "Verify Google keys" }).click();
  await expect(popup.locator("li").filter({ hasText: "Map key: the map" })).toHaveClass("key-bad");
  await expect(popup).toContainText("RefererNotAllowedMapError");
  await expect(popup).toContainText(`${new URL(ga.url()).origin}/*`);
  await popup.getByRole("button", { name: "OK" }).click();
  await row(`DELETE FROM "reminder_log" WHERE "key" LIKE 'maps:map:%'`);

  const asked = await google(page);
  const clean = noConsoleErrors(page);
  await openMap(page);
  expect(await page.content()).not.toContain(KEY);
  expect(asked).toHaveLength(1);
  const u = new URL(asked[0]).searchParams;
  expect([u.get("key"), u.get("region"), u.get("language")]).toEqual([KEY, "IN", "en"]);
  clean();

  // Its own policy, and nobody else's: visitors, an address opened by itself, another site.
  const url = "/api/map-frame?lang=en&theme=light";
  const inside = await page.request.get(url, { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" } });
  expect(inside.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(inside.headers()["content-security-policy"]).toMatch(/default-src 'none'.*frame-ancestors 'self'.*script-src 'nonce-/);
  expect((await page.request.get("/map")).headers()["x-frame-options"]).toBe("DENY");
  const before = await loads();
  expect((await request.get(url)).status()).toBe(401);
  expect((await page.request.get(url, { headers: { "sec-fetch-dest": "document", "sec-fetch-site": "none" } })).status()).toBe(404);
  expect((await page.request.get(url, { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "cross-site" } })).status()).toBe(404);
  const odd = await page.request.get(`/api/map-frame?lang="><script>x</script>&theme="><b>`, { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" } });
  expect(await odd.text()).not.toMatch(/<script>x|"><b>/);
  expect(await loads()).toBe(before + 1);
});

test("marked as attended: its green pin is on the map; filters, the card, private and cancelled ones", async ({ browser }) => {
  test.setTimeout(400_000);
  const page = await signedInPage(browser, "one");
  await google(page);
  const clean = noConsoleErrors(page);
  const hall = await place("hall", LAT, LNG);
  const p = await programme("opening", hall, "now", "planned");
  const secret = await place("secret place", LAT - 0.05, LNG);
  await programme("secret", secret, "now", "attended", "private");
  const off = await place("cancelled place", LAT + 0.05, LNG);
  await programme("cancelled", off, "now", "cancelled");
  await programme("missed", off, "now", "missed");

  await openMap(page);
  // Pins of other tests, or the words that there is nothing: never an empty map without a word.
  await expect.poll(async () => (await frame(page).locator(".pin, .many").count()) + (await page.locator(".map-none").count())).toBeGreaterThan(0);
  await expect(frame(page).getByRole("button", { name: name("hall") })).toHaveCount(0);

  await page.goto(`/programmes/${p}`);
  await page.getByRole("button", { name: /^Attended/ }).first().click();
  await expect.poll(async () => (await row(`SELECT "status" FROM "programmes" WHERE "id" = $1::uuid`, [p]))[0].status).toBe("attended");
  await openMap(page);
  const pin = frame(page).getByRole("button", { name: `${name("hall")}, 1` });
  await expect(pin).toBeVisible();
  await expect(pin).toHaveAttribute("data-kind", "done");
  expect(await frame(page).locator("body").innerText()).not.toMatch(/secret place|cancelled place/);

  await pin.click();
  const card = page.locator(".map-card");
  await expect(card).toContainText(name("opening"));
  await expect(card).toContainText("Attended once");
  await expect(card.getByRole("link", { name: "Show the way" })).toHaveAttribute("href", /destination=8\.\d+,74\.\d+/);
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toHaveCount(0);

  // Three places of one year: two so close that they join into a number, one coming, one work-free.
  const [a, b, c] = [await place("north", LAT + 1, LNG), await place("north gate", LAT + 1.0004, LNG), await place("south", LAT, LNG + 1)];
  await programme("n1", a, `${YEAR}-03-05 05:00`);
  await programme("n2", a, `${YEAR}-04-05 05:00`, "attended", "wedding");
  await programme("n3", b, `${YEAR}-03-06 05:00`);
  await programme("s1", c, `${YEAR}-03-07 05:00`, "planned");
  await openMap(page);
  const opened = await loads();
  await page.getByLabel("Year").selectOption(String(YEAR));
  await expect(frame(page).locator(".many, .pin")).toHaveCount(1);
  await page.getByRole("button", { name: "Upcoming" }).click();
  await expect(frame(page).locator(".many")).toHaveText("3");
  await expect(frame(page).getByRole("button", { name: `${name("south")}, 1` })).toHaveAttribute("data-kind", "next");
  await frame(page).locator(".many").click();
  await expect(frame(page).getByRole("button", { name: `${name("north")}, 2` })).toBeVisible();
  await page.getByLabel("Month").selectOption("04");
  await expect(frame(page).getByRole("button", { name: `${name("north")}, 1` })).toBeVisible();
  await expect(frame(page).locator(".pin")).toHaveCount(1);
  await page.getByLabel("Type").selectOption("official");
  await expect(page.getByText("Nothing here for this choice.")).toBeVisible();
  // Choosing opens no new map.
  expect(await loads()).toBe(opened);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  clean();
});

test("the list: never visited, a missing position asks for a link, and every programme there follows", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  await google(page);
  const clean = noConsoleErrors(page);
  const lost = await place("lost", null, null);
  const p = await programme("lost one", lost, `${YEAR}-05-05 05:00`);
  await programme("only cancelled", await place("never", LAT + 2, LNG), `${YEAR}-05-05 05:00`, "cancelled");
  await page.goto("/map?v=list");
  await page.getByLabel("Search a place").fill(name("never"));
  await expect(page.locator(".place-row")).toContainText("Not visited yet");
  await page.getByLabel("Search a place").fill(name("lost"));
  await page.getByRole("button", { name: "Add map link" }).click();
  const save = page.getByRole("button", { name: "Save", exact: true });
  await page.getByLabel("Google Maps link").fill("the school near the temple");
  await save.click();
  await expect(page.getByText("This link does not show the place for certain.")).toBeVisible();
  expect((await row(`SELECT "latitude" FROM "places" WHERE "id" = $1::uuid`, [lost]))[0].latitude).toBeNull();
  await page.getByLabel("Google Maps link").fill(`${LAT + 0.5}, ${LNG}`);
  await save.dblclick();
  await expect.poll(async () => (await row(`SELECT "latitude" FROM "places" WHERE "id" = $1::uuid`, [lost]))[0].latitude).toBeCloseTo(LAT + 0.5, 3);
  await expect(page.locator(".place-row")).toContainText("Attended once");
  await expect(page.getByRole("button", { name: "Add map link" })).toHaveCount(0);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "action" = 'place.save' AND "entityId" = $1`, [lost])).toHaveLength(1);
  await page.goto(`/programmes/${p}`);
  const way = page.locator(`a[href*="destination="]`).first();
  await expect(way).toBeVisible();
  expect(Number(/destination=([\d.]+)/.exec((await way.getAttribute("href")) ?? "")?.[1])).toBeCloseTo(LAT + 0.5, 3);

  // Changed by somebody else meanwhile: refused, nothing is overwritten.
  await page.goto("/map?v=list");
  await page.getByLabel("Search a place").fill(name("lost"));
  await page.getByRole("button", { name: `Edit the place: ${name("lost")}` }).click();
  await row(`UPDATE "places" SET "name" = $2, "updatedAt" = now() WHERE "id" = $1::uuid`, [lost, name("lost and found")]);
  await page.getByLabel("Name of the place").fill(name("mine"));
  await save.click();
  await expect(page.locator(".sheet .form-answer.is-error")).toBeVisible();
  expect((await row(`SELECT "name" FROM "places" WHERE "id" = $1::uuid`, [lost]))[0].name).toBe(name("lost and found"));
  clean();
});

test("past the free amount, or when Google does not open: the list, and Google is not asked", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const asked = await google(page);
  // The month's free amount: 9,000 openings.
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()).slice(0, 8);
  await row(`DELETE FROM "reminder_log" WHERE "key" LIKE 'maps:map:%'`);
  await row(`INSERT INTO "reminder_log" ("key") SELECT 'maps:map:' || $1 || '00:' || i FROM generate_series(1, 8999) i`, [month]);
  await openMap(page);
  expect(asked).toHaveLength(1);
  await page.goto("/map");
  await expect(page.getByText("The free use of Google's map is over for now.")).toBeVisible();
  await expect(page.locator("iframe.map-frame")).toHaveCount(0);
  const late = await page.request.get("/api/map-frame", { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" } });
  expect(await late.text()).not.toContain(KEY);
  expect(await loads()).toBe(9000);
  await row(`DELETE FROM "reminder_log" WHERE "key" LIKE 'maps:map:%'`);

  await page.context().unroute("https://maps.googleapis.com/**");
  await page.context().route("https://maps.googleapis.com/**", (r) => r.abort());
  await page.goto("/map");
  await expect(page.getByText("Google Maps could not be opened.")).toBeVisible();
  await expect(page.getByText("Google did not answer.")).toBeVisible();

  // Google refuses the key: the page says which reason Google gives and what to do.
  await page.context().unroute("https://maps.googleapis.com/**");
  await page.context().route("https://maps.googleapis.com/**", (r) => r.fulfill({ contentType: "text/javascript", body: `console.error("Google Maps JavaScript API error: RefererNotAllowedMapError\\nhttps://developers.google.com/maps"); window.gm_authFailure();` }));
  await page.goto("/map");
  await expect(page.getByText("RefererNotAllowedMapError")).toBeVisible();
  await expect(page.locator(".map-problem")).toContainText(`${new URL(page.url()).origin}/*`);
});

test("“Use where I am now”: a typed name keeps its name and gets the phone's position; a refusal is said", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const lost = await place("here", null, null);
  await programme("here one", lost, `${YEAR}-06-05 05:00`);
  const edit = async () => {
    await page.goto("/map?v=list");
    await page.getByLabel("Search a place").fill(name("here"));
    await page.getByRole("button", { name: "Add map link" }).click();
  };
  const here = page.getByRole("button", { name: "Use where I am now" });

  // Not allowed by the person: said, nothing written.
  await edit();
  await here.click();
  await expect(page.getByText("The phone does not let this site see the position.")).toBeVisible();
  await expect(page.getByLabel("Google Maps link")).toHaveValue("");

  await page.context().grantPermissions(["geolocation"]);
  // A guess of some kilometres (a computer) is not taken.
  await page.context().setGeolocation({ latitude: LAT + 0.7, longitude: LNG, accuracy: 3000 });
  await edit();
  await here.click();
  await expect(page.getByText("The position is not exact enough.")).toBeVisible();
  await expect(page.getByLabel("Google Maps link")).toHaveValue("");

  await page.context().setGeolocation({ latitude: LAT + 0.7, longitude: LNG, accuracy: 12 });
  await here.click();
  await expect(page.getByText("Position added (within 12 m).")).toBeVisible();
  expect((await row(`SELECT "latitude" FROM "places" WHERE "id" = $1::uuid`, [lost]))[0].latitude).toBeNull();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await row(`SELECT "latitude" FROM "places" WHERE "id" = $1::uuid`, [lost]))[0].latitude).toBeCloseTo(LAT + 0.7, 4);

  // The programme form: the name, and the position below it.
  await page.context().setGeolocation({ latitude: LAT + 0.8, longitude: LNG, accuracy: 9 });
  await page.goto("/programmes/new");
  await page.getByLabel("Place", { exact: true }).fill(name("temple ground"));
  await here.click();
  // The name stays as typed; the position goes into the link field below it (owner, 25 Dec 2026).
  await expect(page.getByLabel("Place", { exact: true })).toHaveValue(name("temple ground"));
  await expect(page.locator("#placeLink")).toHaveValue(/^\d+\.\d{6}, \d+\.\d{6}$/);
  await page.locator("#title").fill(name("from here"));
  await page.locator("#date").fill(`${YEAR}-07-07`);
  await page.locator("#start").fill("10:00");
  await page.locator("form.form button.btn-pri").click();
  const saved = () => row(`SELECT p."name", p."latitude" FROM "programmes" g JOIN "places" p ON p."id" = g."placeId" WHERE g."title" = $1`, [name("from here")]);
  await expect.poll(async () => (await saved()).length).toBe(1);
  const [got] = await saved();
  expect(got.name).toBe(name("temple ground"));
  expect(got.latitude).toBeCloseTo(LAT + 0.8, 4);
  clean();
});

test("a programme's place: the name as people say it and a pasted link, which a tap opens", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const spot = `https://www.google.com/maps/place/Bridge/@8.93,76.54,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d8.9312!4d76.5411`;
  const saved = (title: string) => row(`SELECT g."id", g."version", p."name", p."link", p."latitude" FROM "programmes" g JOIN "places" p ON p."id" = g."placeId" WHERE g."title" = $1`, [name(title)]);
  const save = () => page.locator(".prog-form > button[type=submit]").click();
  await page.goto("/programmes/new");
  await page.locator("#title").fill(name("bridge"));
  await page.locator("#date").fill(`${YEAR}-07-09`);
  await page.locator("#start").fill("10:00");
  // Another site's address is refused, and what was typed stays.
  await page.locator("#place").fill(name("just past the bridge"));
  await page.locator("#placeLink").fill("https://maps.google.com.example.org/x");
  await save();
  await expect(page.getByText("This is not a Google Maps link.")).toBeVisible();
  await expect(page.locator("#place")).toHaveValue(name("just past the bridge"));
  await page.getByRole("alertdialog").getByRole("button", { name: "OK", exact: true }).click();
  await page.locator("#placeLink").fill(spot);
  await save();
  await expect.poll(async () => (await saved("bridge")).length).toBe(1);
  const [got] = await saved("bridge");
  expect(got.name).toBe(name("just past the bridge"));
  expect(got.link).toBe(spot);
  expect(got.latitude).toBeCloseTo(8.9312, 4);
  await page.goto(`/programmes/${got.id}`);
  await expect(page.locator(`a[href="${spot}"]`)).toHaveAttribute("rel", /noopener/);

  // Editing shows both again; a new name keeps the link.
  await page.goto(`/programmes/${got.id}/edit`);
  await expect(page.locator("#placeLink")).toHaveValue(spot);
  await page.locator("#place").fill(name("near the bridge"));
  await save();
  await expect.poll(async () => (await saved("bridge"))[0].name).toBe(name("near the bridge"));
  expect((await saved("bridge"))[0].link).toBe(spot);
  // Only the position changed: it is saved and stands in the history without the numbers.
  await page.goto(`/programmes/${got.id}/edit`);
  await page.locator("#placeLink").fill("8.950000, 76.550000");
  await save();
  await expect.poll(async () => (await saved("bridge"))[0].latitude).toBeCloseTo(8.95, 4);
  await page.goto(`/programmes/${got.id}/history`);
  await expect(page.locator(".history-row").first()).toContainText("Position on the map");
  clean();
});
