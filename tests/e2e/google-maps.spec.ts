import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// Google Maps in the office's forms. Google itself is played by tests/e2e/fake-google.mjs inside the
// test server; the keys are made up and taken away again at the end.
const run = Date.now();
const DAY = "2027-07-06";
const SERVER = `fake-server-key-${run}`;
const MAP = `fake-map-key-${run}`;
let db: pg.Client;
const ids: Record<string, string> = {};
const insert = async (sql: string, values: unknown[]) => (await db.query(`${sql} RETURNING id`, values)).rows[0].id as string;
const venues = async () => (await db.query(`SELECT name, address, latitude, longitude FROM venues WHERE name LIKE 'E2E Town Hall%' ORDER BY name`)).rows;
const calls = async (kind: string) => Number((await db.query(`SELECT count(*) FROM reminder_log WHERE key LIKE $1`, [`maps:${kind}:%`])).rows[0].count);
const maps = (page: Page) => page.locator("#section-maps");

test.describe.serial("Google Maps", () => {
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    await db.query(`DELETE FROM reminder_log WHERE key LIKE 'maps:%'`);
    ids.mine = (await db.query(`SELECT e.id FROM executives e JOIN executive_assignments x ON x."executiveId" = e.id JOIN "user" u ON u.id = x."userId" WHERE u.role = 'pa' AND e.name NOT LIKE 'E2E%' LIMIT 1`)).rows[0].id;
    ids.other = await insert(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [`E2E Maps other ${run}`]);
    const venue = (name: string, lat: number, lng: number) => insert(`INSERT INTO venues (id, name, latitude, longitude, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now())`, [name, lat, lng]);
    ids.north = await venue(`E2E Maps north ${run}`, 8.8932, 76.6141);
    ids.south = await venue(`E2E Maps south ${run}`, 8.5241, 76.9366);
    const programme = (executive: string, title: string, start: string, end: string, at: string) =>
      insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", "venueId", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3::timestamptz AT TIME ZONE 'UTC', $4::timestamptz AT TIME ZONE 'UTC', $5, 'PLANNED', now())`, [executive, title, `${DAY}T${start}+05:30`, `${DAY}T${end}+05:30`, at]);
    ids.a = await programme(ids.mine, `E2E maps first ${run}`, "09:00", "10:00", ids.north);
    ids.b = await programme(ids.mine, `E2E maps second ${run}`, "14:00", "15:00", ids.south);
    ids.x = await programme(ids.other, `E2E maps hidden one ${run}`, "09:00", "10:00", ids.north);
    ids.y = await programme(ids.other, `E2E maps hidden two ${run}`, "14:00", "15:00", ids.south);
  });
  test.afterAll(async () => {
    await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[]) OR title LIKE $2`, [[ids.a, ids.b, ids.x, ids.y].filter(Boolean), `E2E maps % ${run}`]);
    await db.query(`DELETE FROM venues WHERE id = ANY($1::uuid[]) OR name LIKE 'E2E Town Hall%'`, [[ids.north, ids.south].filter(Boolean)]);
    await db.query(`DELETE FROM executives WHERE id = $1`, [ids.other]);
    await db.query(`DELETE FROM system_settings WHERE key LIKE 'maps.%' AND "updatedById" = (SELECT id FROM "user" WHERE role = 'superadmin' LIMIT 1)`);
    await db.query(`DELETE FROM reminder_log WHERE key LIKE 'maps:%'`);
    await db.end();
  });

  test.describe("without a key", () => {
    test.use({ storageState: authFile("pa") });
    test("nothing about Google is offered, and everything is typed as before", async ({ page }) => {
      await page.goto("/programmes/new");
      await expect(page.getByLabel("Programme title")).toBeVisible();
      await page.getByRole("searchbox").fill("E2E Town Hall");
      await expect(page.getByText("No venue matches")).toBeVisible();
      await expect(page.getByRole("button", { name: "Find on Google Maps" })).toHaveCount(0);
      await page.goto(`/programmes/${ids.a}`);
      await expect(page.getByRole("link", { name: "Open in Google Maps" })).toBeVisible();
      await expect(page.locator("iframe")).toHaveCount(0);
    });
  });

  test.describe("System configuration", () => {
    test.use({ storageState: authFile("superadmin") });
    test("two different keys; a refused key is said; the check says what works; no key comes back to the browser", async ({ page }) => {
      await page.goto("/settings/system");
      await expect(maps(page).getByText("How to get the keys")).toBeVisible();
      const save = async (server: string, map: string) => {
        await maps(page).getByLabel("Server key", { exact: true }).fill(server);
        await maps(page).getByLabel("Map key", { exact: true }).fill(map);
        await maps(page).getByRole("button", { name: "Save" }).click();
      };
      await save(SERVER, SERVER);
      await expect(maps(page).getByText(/Use two different keys/)).toBeVisible();
      expect((await db.query(`SELECT 1 FROM system_settings WHERE key LIKE 'maps.%Key'`)).rowCount).toBe(0);
      await save(`fake-refused-key-${run}`, MAP);
      await expect(maps(page).getByText("Saved.", { exact: true })).toBeVisible();
      await maps(page).getByRole("button", { name: "Check the server key" }).click();
      await expect(maps(page).getByText(/Google refused the key/)).toBeVisible();
      // The map key again in the other box, one at a time: still refused.
      await save(MAP, "");
      await expect(maps(page).getByText(/Use two different keys/)).toBeVisible();
      await save(SERVER, "");
      await expect(maps(page).getByText("Saved.", { exact: true })).toBeVisible();
      await maps(page).getByRole("button", { name: "Check the server key" }).click();
      await expect(maps(page).getByText(/Places API \(New\): works\. Routes API: works\./)).toBeVisible();
      await page.reload();
      await expect(maps(page).getByText(/of 300 today/).first()).toBeVisible();
      expect(await page.content()).not.toContain(SERVER);
      // The office's own limit: never more than the free amount, and 0 stops Google at once.
      const limit = async (n: string) => {
        await maps(page).getByLabel(/Most look-ups a day/).fill(n);
        await maps(page).getByRole("button", { name: "Save" }).click();
      };
      await limit("301");
      await expect(maps(page).getByText("Enter 0 to 300.")).toBeVisible();
      await limit("0");
      await expect(maps(page).getByText("Saved.", { exact: true })).toBeVisible();
      const used = [await calls("suggest"), await calls("route")];
      await maps(page).getByRole("button", { name: "Check the server key" }).click();
      await expect(maps(page).getByText(/Routes API: today's look-ups are used up/)).toBeVisible();
      expect([await calls("suggest"), await calls("route")]).toEqual(used);
      await limit("");
      await expect(maps(page).getByText("Saved.", { exact: true })).toBeVisible();
      const logged = (await db.query(`SELECT string_agg(summary || coalesce(data::text, ''), ' ') AS s FROM audit_logs WHERE action LIKE 'setting.%'`)).rows[0].s as string;
      expect(logged).not.toContain(SERVER);
      expect(logged).not.toContain(MAP);
    });
  });

  test.describe("with a key", () => {
    test.use({ storageState: authFile("pa") });

    test("Add popup: type, find, choose; the place is saved once and the programme gets it", async ({ page }) => {
      const before = await calls("suggest");
      await page.goto(`/calendar?view=day&date=${DAY}`);
      await page.getByRole("main").getByRole("button", { name: "Add programme" }).first().click();
      const popup = page.getByRole("dialog");
      await popup.getByLabel("What").or(popup.locator("[name=title]")).first().fill(`E2E maps quick ${run}`);
      await popup.getByRole("searchbox").fill("nowhere at all");
      expect(await calls("suggest")).toBe(before); // nothing while typing
      await popup.getByRole("searchbox").press("Enter"); // asks Google, does not send the form
      await expect(popup.getByText(/Google found no such place/)).toBeVisible();
      await popup.getByRole("searchbox").fill("town hall");
      await popup.getByRole("button", { name: "Find on Google Maps" }).click();
      const first = popup.getByRole("list", { name: "Choose the place" }).getByRole("button", { name: /Vadakara/ });
      const looked = await calls("details");
      await first.evaluate((b: HTMLButtonElement) => (b.click(), b.click()));
      await expect(popup.getByText("Chosen and saved: E2E Town Hall")).toBeVisible();
      expect(await calls("details")).toBe(looked + 1); // a double tap asks Google once
      expect(await venues()).toEqual([{ name: "E2E Town Hall", address: "Vadakara, Kerala", latitude: 11.6084, longitude: 75.5917 }]);
      // Its position counts at once: hours away from the programme before it.
      await popup.locator("[name=time]").fill("18:00");
      await popup.getByRole("checkbox", { name: "Add it anyway" }).check();
      await popup.getByLabel("Reason").fill("E2E test");
      await popup.getByRole("button", { name: /^Add/ }).last().click();
      await expect(popup).toBeHidden();
      const { rows } = await db.query(`SELECT v.name FROM programmes p JOIN venues v ON v.id = p."venueId" WHERE p.title = $1`, [`E2E maps quick ${run}`]);
      expect(rows).toEqual([{ name: "E2E Town Hall" }]);
      await db.query(`DELETE FROM programmes WHERE title = $1`, [`E2E maps quick ${run}`]);
    });

    test("full form: the same place again is not a second copy; another one of that name is told apart", async ({ page }) => {
      await page.goto("/programmes/new");
      const find = async (word: RegExp) => {
        await page.getByRole("searchbox").fill("");
        await page.getByRole("searchbox").fill("e2e town hall");
        await page.getByRole("button", { name: "Find on Google Maps" }).click();
        await page.getByRole("list", { name: "Choose the place" }).getByRole("button", { name: word }).click();
      };
      await find(/Vadakara/);
      await expect(page.getByText("Chosen: E2E Town Hall", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Venue", { exact: true }).locator("option:checked")).toHaveText("E2E Town Hall");
      await find(/Kollam/);
      await expect(page.getByText("Chosen and saved: E2E Town Hall, Kollam, Kerala")).toBeVisible();
      expect((await venues()).map((v) => v.name)).toEqual(["E2E Town Hall", "E2E Town Hall, Kollam, Kerala"]);
    });

    test("venue form: a name fills the form, and nothing is saved until Save", async ({ page }) => {
      const had = (await venues()).length;
      await page.goto("/venues/new");
      await page.getByLabel(/Place name, Google Maps link/).fill("town hall");
      await expect(page.getByRole("button", { name: "Fetch" })).toHaveCount(0);
      await page.getByRole("button", { name: "Find on Google Maps" }).click();
      await page.getByRole("button", { name: /Kollam/ }).click();
      await expect(page.getByText("Filled in. Check it, then save.")).toBeVisible();
      await expect(page.getByLabel("Latitude")).toHaveValue("8.8932");
      await expect(page.getByLabel("Venue name")).toHaveValue("E2E Town Hall");
      await expect(page.getByLabel("Address")).toHaveValue("Kollam, Kerala");
      expect((await venues()).length).toBe(had);
      // A link still works in the same box.
      await page.getByLabel(/Place name, Google Maps link/).fill("8.3799, 76.9905");
      await page.getByRole("button", { name: "Fetch" }).click();
      await expect(page.getByLabel("Latitude")).toHaveValue("8.3799");
    });

    test("km and time between two programmes: filled by Google, saved only by the person", async ({ page, browser }) => {
      const routes = async () => (await db.query(`SELECT "distanceKm", minutes FROM venue_routes WHERE "venueAId" IN ($1, $2) AND "venueBId" IN ($1, $2)`, [ids.north, ids.south])).rows;
      await page.goto(`/calendar?view=day&date=${DAY}`);
      const gap = page.getByRole("main").locator('details:has(button[aria-haspopup="dialog"])').first();
      await gap.locator("summary").click();
      await gap.getByRole("button", { name: "Travel and tea" }).click();
      const popup = page.getByRole("dialog");
      const sent = page.waitForRequest((r) => Boolean(r.headers()["next-action"]));
      await popup.getByRole("button", { name: "Get km and time from Google" }).click();
      const request = await sent;
      await expect(popup.getByText(/From Google, without traffic/)).toBeVisible();
      await expect(popup.getByLabel("Km")).toHaveValue("54.3");
      await expect(popup.getByLabel("Hours")).toHaveValue("1");
      await expect(popup.getByLabel("Minutes")).toHaveValue("25");
      expect(await routes()).toEqual([]);
      await popup.getByRole("button", { name: "Save" }).click();
      await expect(popup).toBeHidden();
      expect(await routes()).toEqual([{ distanceKm: 54.3, minutes: 85 }]);

      // The same look-up sent by somebody who may not, or about programmes they may not see: no call to Google.
      const used = await calls("route");
      const { "next-action": action, "content-type": type, "next-router-state-tree": tree } = request.headers();
      const send = async (who: "pa" | "executive" | null, data: string, origin = process.env.E2E_BASE_URL!) => {
        const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: who ? authFile(who) : { cookies: [], origins: [] } });
        const r = await ctx.request.post("/calendar", { headers: { "next-action": action, "content-type": type, "next-router-state-tree": tree, origin }, data: Buffer.from(data), maxRedirects: 0, failOnStatusCode: false });
        const text = await r.text();
        await ctx.close();
        return text;
      };
      const body = request.postDataBuffer()!.toString("utf8");
      for (const [who, data, origin] of [["pa", body.replaceAll(ids.a, ids.x).replaceAll(ids.b, ids.y)], ["pa", body.replaceAll(ids.b, ids.y)], ["executive", body], [null, body], ["pa", body, "https://evil.example"], ["pa", body.replaceAll(ids.b, "' OR 1=1 --")]] as const)
        expect(await send(who, data, origin)).not.toContain("54.3");
      expect(await calls("route")).toBe(used);
      expect(await send("pa", body)).toContain("54.3"); // the control
    });

    test("the map opens on a programme with the map key only", async ({ page }) => {
      // The browser is not let out to Google either.
      await page.route("https://www.google.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<p>map</p>" }));
      const asked: string[] = [];
      page.on("request", (r) => r.url().startsWith("https://www.google.com/") && asked.push(r.url()));
      await page.goto(`/programmes/${ids.a}`);
      await expect(page.getByText("Map", { exact: true })).toBeVisible();
      expect(asked).toEqual([]); // not before it is opened
      await page.getByText("Map", { exact: true }).click();
      await expect(page.frameLocator("iframe").getByText("map")).toBeVisible();
      const url = new URL(asked[0]);
      expect([url.pathname, url.searchParams.get("key"), url.searchParams.get("q")]).toEqual(["/maps/embed/v1/place", MAP, "8.8932,76.6141"]);
      expect(await page.content()).not.toContain(SERVER);
    });

    test("today's free amount used up: said plainly, Google is not asked, typing still works", async ({ page, context }) => {
      await db.query(`INSERT INTO reminder_log (key) SELECT 'maps:route:' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') || ':fill-' || n FROM generate_series(1, 300) n`);
      await context.addCookies([{ name: "es-lang", value: "ml", url: process.env.E2E_BASE_URL! }]);
      await page.goto(`/calendar?view=day&date=${DAY}`);
      const gap = page.getByRole("main").locator('details:has(button[aria-haspopup="dialog"])').first();
      await gap.locator("summary").click();
      await gap.getByRole("button", { name: "യാത്ര, ചായ" }).click();
      const popup = page.getByRole("dialog");
      const used = await calls("route");
      await popup.getByRole("button", { name: "ദൂരവും സമയവും Google-ൽ നിന്ന്" }).click();
      await expect(popup.getByText(/ഇന്നത്തെ സൗജന്യ Google തിരച്ചിൽ തീർന്നു/)).toBeVisible();
      expect(await calls("route")).toBe(used);
      await popup.getByLabel("കി.മീ.").fill("60");
      await popup.getByRole("button", { name: "സേവ് ചെയ്യുക" }).click();
      await expect(popup).toBeHidden();
    });
  });
});
