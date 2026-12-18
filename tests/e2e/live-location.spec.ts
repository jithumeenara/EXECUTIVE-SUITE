import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// Live location: a driver shares it with the bot on Telegram (through the webhook, as Telegram sends
// it), and only the office of that executive sees the last position, until the trip is over.

const BASE = process.env.E2E_BASE_URL!;
const run = Date.now();
const CHAT = 960_000_000 + (run % 1_000_000) * 10;
const STRANGER = CHAT + 1;
const DRIVER = `E2E Live driver ${run}`;
const webhookSecret = () => createHmac("sha256", Buffer.from(envValue("SETTINGS_ENCRYPTION_KEY"), "base64url")).update("telegram-webhook-v1").digest("base64url");
const worker = () => execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "--conditions=react-server", "tests/e2e/live-location-run.ts"], { encoding: "utf8", env: process.env });

let updateId = run % 1_000_000;
const seconds = () => Math.floor(Date.now() / 1000);
type Place = { latitude: number; longitude: number; live_period?: number };
async function send(api: APIRequestContext, kind: "message" | "edited_message", id: number, location: Place, chat = CHAT, from = chat): Promise<{ text?: string }> {
  const res = await api.post(`${BASE}/api/telegram/webhook`, {
    headers: { "x-telegram-bot-api-secret-token": webhookSecret() },
    data: { update_id: updateId++, [kind]: { message_id: id, date: seconds(), ...(kind === "edited_message" ? { edit_date: seconds() } : {}), chat: { id: chat, type: "private" }, from: { id: from, is_bot: false }, location: { horizontal_accuracy: 12, ...location } } },
  });
  expect(res.status()).toBe(200);
  return res.json();
}

let db: pg.Client;
const ids: Record<string, string> = {};
const insert = async (sql: string, values: unknown[]) => (await db.query(`${sql} RETURNING id`, values)).rows[0].id as string;
const rows = async () => (await db.query(`SELECT "positionSealed", role, "driverId" FROM live_locations WHERE "executiveId" = $1`, [ids.executive])).rows;
const KOLLAM = { latitude: 8.89321, longitude: 76.61412 };
const ATTINGAL = { latitude: 8.69612, longitude: 76.81533 };
const live = (p: Place) => ({ ...p, live_period: 3600 });

test.describe.serial("live location through Telegram", () => {
  test.use({ storageState: authFile("admin"), viewport: { width: 390, height: 844 } });
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    ids.executive = await insert(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [`E2E Live executive ${run}`]);
    ids.venue = await insert(`INSERT INTO venues (id, name, latitude, longitude, "updatedAt") VALUES (gen_random_uuid(), $1, 8.5241, 76.9366, now())`, [`E2E Live hall ${run}`]);
    for (const [k, name, chat] of [["driver", DRIVER, CHAT], ["stranger", `E2E Live stranger ${run}`, STRANGER]] as const) {
      ids[k] = await insert(`INSERT INTO drivers (id, name, "isDriver", active, "updatedAt") VALUES (gen_random_uuid(), $1, true, true, now())`, [name]);
      await db.query(`INSERT INTO driver_telegram_links (id, "driverId", "chatId", "telegramUserId") VALUES (gen_random_uuid(), $1, $2, $2)`, [ids[k], String(chat)]);
    }
    const utc = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
    ids.programme = await insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", "venueId", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, 'PLANNED', now())`, [ids.executive, `E2E Live programme ${run}`, utc(90), utc(150), ids.venue]);
    ids.trip = await insert(`INSERT INTO journeys (id, "executiveId", origin, destination, "toProgrammeId", "plannedDeparture", "plannedArrival", "updatedAt") VALUES (gen_random_uuid(), $1, 'Guest house', 'Live hall', $2, $3, $4, now())`, [ids.executive, ids.programme, utc(0), utc(80)]);
    await db.query(`INSERT INTO journey_segments (id, "journeyId", position, mode, "fromPlace", "toPlace", "departAt", "arriveAt", "driverId", "updatedAt") VALUES (gen_random_uuid(), $1, 1, 'ROAD_OWN_CAR', 'Guest house', 'Live hall', $2, $3, $4, now())`, [ids.trip, utc(0), utc(80), ids.driver]);
  });
  test.afterAll(async () => {
    await db.query(`DELETE FROM journeys WHERE "executiveId" = $1`, [ids.executive]);
    await db.query(`DELETE FROM programmes WHERE "executiveId" = $1`, [ids.executive]);
    await db.query(`DELETE FROM drivers WHERE id = ANY($1::uuid[])`, [[ids.driver, ids.stranger]]);
    await db.query(`DELETE FROM venues WHERE id = $1`, [ids.venue]);
    await db.query(`DELETE FROM executives WHERE id = $1`, [ids.executive]);
    await db.end();
  });

  test("the driver shares it: the office sees where, how far and since when; nobody else does", async ({ page, request, browser }) => {
    // One position that does not move: the bot says how to share a live one. Nothing is kept.
    expect((await send(request, "message", 100, KOLLAM)).text).toContain("Share My Live Location");
    expect(await rows()).toEqual([]);
    // Somebody who is on nobody's day, and a chat that only says it is the driver's: nothing is kept.
    expect((await send(request, "message", 100, live(KOLLAM), STRANGER)).text).toContain("not on anybody's day");
    expect((await send(request, "message", 100, live(KOLLAM), CHAT, STRANGER)).text).toContain("not linked");
    expect(await rows()).toEqual([]);

    const page1 = `/?exec=${ids.executive}`;
    await page.goto(page1);
    await expect(page.getByRole("region", { name: "Live", exact: true })).toHaveCount(0);
    expect((await send(request, "message", 101, live(KOLLAM))).text).toContain(`E2E Live executive ${run}`);
    // The open page finds out by itself.
    const card = page.getByRole("region", { name: "Live", exact: true });
    await expect(card).toContainText(DRIVER, { timeout: 40_000 });
    await expect(card).toContainText("driver");
    await expect(card).toContainText(/About \d+ km, .* to E2E Live hall/);
    await expect(card.getByRole("link", { name: "Open in Google Maps" })).toHaveAttribute("href", /query=8\.89321,76\.61412/);

    // A new position replaces it, also on the open page; more than one in 20 seconds is not read.
    await send(request, "edited_message", 101, live(ATTINGAL));
    await send(request, "edited_message", 101, live({ latitude: 1, longitude: 1 }));
    await expect(card.getByRole("link", { name: "Open in Google Maps" })).toHaveAttribute("href", /query=8\.69612,76\.81533/, { timeout: 40_000 });
    const kept = await rows();
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ role: "driver", driverId: ids.driver });
    expect(kept[0].positionSealed).not.toContain("8.69");
    await page.goto(`/travel/${ids.trip}`);
    await expect(page.getByRole("region", { name: "Live", exact: true })).toContainText(DRIVER);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Not the PA of another executive, not an executive, not somebody who is signed out.
    const url = `/api/live-location?exec=${ids.executive}`;
    const ok = await page.request.get(url);
    expect(ok.status()).toBe(200);
    expect(ok.headers()["cache-control"]).toContain("no-store");
    for (const state of [authFile("pa"), authFile("executive"), { cookies: [], origins: [] }]) {
      const other = await browser.newContext({ storageState: state });
      const res = await other.request.get(`${BASE}${url}`, { maxRedirects: 0 });
      expect(res.status()).not.toBe(200);
      expect(await res.text()).not.toContain("8.69");
      await other.close();
    }
    expect((await page.request.get("/api/live-location?exec=1 OR 1=1")).status()).toBe(404);
    const logged = (await db.query(`SELECT summary, coalesce(data::text, '') AS data FROM audit_logs WHERE "entityId" = $1 AND action LIKE 'live.%'`, [ids.executive])).rows;
    expect(logged).toHaveLength(1);
    expect(JSON.stringify(logged)).not.toMatch(/8\.[68]9|76\.[68]/);
  });

  test("during a hidden programme a PA not given it sees nobody's position; the Admin still does", async ({ page, browser }) => {
    const pa = (await db.query(`SELECT id FROM "user" WHERE email = 'pa@demo.local'`)).rows[0].id;
    const utc = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
    await db.query(`INSERT INTO executive_assignments (id, "executiveId", "userId", role) VALUES (gen_random_uuid(), $1, $2, 'BACKUP')`, [ids.executive, pa]);
    const url = `/api/live-location?exec=${ids.executive}`;
    const asPa = async () => {
      const ctx = await browser.newContext({ storageState: authFile("pa") });
      const res = await ctx.request.get(`${BASE}${url}`);
      const body = await res.text();
      await ctx.close();
      return { status: res.status(), body };
    };
    try {
      // The PA of this executive sees the driver while nothing private is on.
      expect((await asPa()).body).toContain(DRIVER);
      const secret = await insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, privacy, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, 'ONGOING', 'HIDDEN', now())`, [ids.executive, `E2E Live secret ${run}`, utc(-10), utc(30)]);
      const seen = await asPa();
      expect(seen.status).toBe(200);
      expect(seen.body).not.toContain(DRIVER);
      expect(seen.body).not.toContain("8.69");
      // The Admin sees every private programme, so the position too.
      expect(await (await page.request.get(url)).text()).toContain(DRIVER);
      // Around it too: waiting before it starts, and a while after it ends (a position stays shown 30 minutes).
      const set = (status: string, start: number, end: number) => db.query(`UPDATE programmes SET status = $2, "officialStart" = $3, "officialEnd" = $4 WHERE id = $1`, [secret, status, utc(start), utc(end)]);
      await set("CONFIRMED", 40, 100);
      expect((await asPa()).body, "before it starts").not.toContain(DRIVER);
      await set("COMPLETED", -100, -20);
      expect((await asPa()).body, "just after it ended").not.toContain(DRIVER);
      // Still going on past its end, though nobody wrote down how long.
      await set("ONGOING", -200, -120);
      expect((await asPa()).body, "running over").not.toContain(DRIVER);
      // Marked En route early in the day, hours before it starts: the drive there stays unseen.
      await set("EN_ROUTE", 300, 360);
      expect((await asPa()).body, "en route early").not.toContain(DRIVER);
      // Long over: the position shows again.
      await set("COMPLETED", -300, -200);
      expect((await asPa()).body, "long over").toContain(DRIVER);
      await db.query(`DELETE FROM programmes WHERE id = $1`, [secret]);
    } finally {
      await db.query(`DELETE FROM executive_assignments WHERE "executiveId" = $1 AND "userId" = $2`, [ids.executive, pa]);
    }
  });

  test("stopped by the driver: gone at once; after the trip it is let go by itself", async ({ request }) => {
    test.setTimeout(120_000);
    await send(request, "edited_message", 101, KOLLAM);
    expect(await rows()).toEqual([]);
    // A late update of the stopped one does not bring it back.
    await new Promise((r) => setTimeout(r, 21_000));
    await send(request, "edited_message", 101, live(KOLLAM));
    expect(await rows()).toEqual([]);
    // A new sharing does.
    await send(request, "message", 102, live(KOLLAM));
    expect(await rows()).toHaveLength(1);
    expect(worker()).toContain("RESULT 0");
    await db.query(`UPDATE journeys SET "actualDeparture" = now() AT TIME ZONE 'UTC' - interval '1 hour', "actualArrival" = now() AT TIME ZONE 'UTC', status = 'COMPLETED' WHERE id = $1`, [ids.trip]);
    worker();
    expect(await rows()).toEqual([]);
    expect((await send(request, "message", 103, live(KOLLAM))).text).toContain("trips are over");
    expect(await rows()).toEqual([]);
  });

  test("not linked any more: not shown, and let go", async ({ page, request }) => {
    await db.query(`UPDATE journeys SET "actualArrival" = NULL, status = 'IN_PROGRESS' WHERE id = $1`, [ids.trip]);
    await send(request, "message", 104, live(KOLLAM));
    const asked = async () => (await (await page.request.get(`/api/live-location?exec=${ids.executive}`)).json()).people as { name: string }[];
    expect((await asked()).map((p) => p.name)).toEqual([DRIVER]);
    await db.query(`DELETE FROM driver_telegram_links WHERE "driverId" = $1`, [ids.driver]);
    expect(await asked()).toEqual([]);
    worker();
    expect(await rows()).toEqual([]);
  });
});
