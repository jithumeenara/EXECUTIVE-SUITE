import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// The time between two programmes: km or hours typed by the PA (remembered for the two places) and a
// tea break. Far-off days and places of its own, so the demo data is not in the way.
const run = Date.now();
const [A, B] = [`E2E Gap north ${run}`, `E2E Gap south ${run}`];
const [DAY, OTHER_DAY] = ["2027-06-02", "2027-06-03"];
let db: pg.Client;
const ids: Record<string, string> = {};
const insert = async (sql: string, values: unknown[]) => (await db.query(`${sql} RETURNING id`, values)).rows[0].id as string;
const programme = (executive: string, title: string, start: string, end: string, venue: string) =>
  insert(`INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", "venueId", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3::timestamptz AT TIME ZONE 'UTC', $4::timestamptz AT TIME ZONE 'UTC', $5, 'PLANNED', now())`, [executive, title, `${start}+05:30`, `${end}+05:30`, venue]);
const routes = async () => (await db.query(`SELECT "distanceKm", minutes FROM venue_routes WHERE "venueAId" IN ($1, $2) AND "venueBId" IN ($1, $2)`, [ids.north, ids.south])).rows;
const tea = async (id: string) => (await db.query(`SELECT minutes, place FROM programme_breaks WHERE "programmeId" = $1`, [id])).rows;

async function openGap(page: Page, day: string, change = "Travel and tea", row = /Travel/) {
  await page.goto(`/calendar?view=day&date=${day}`);
  const gap = page.getByRole("main").locator('details:has(button[aria-haspopup="dialog"])').first();
  await gap.locator("summary").filter({ hasText: row }).click();
  await gap.getByRole("button", { name: change }).click();
  return { gap, popup: page.getByRole("dialog") };
}

test.describe.serial("the time between two programmes", () => {
  test.use({ storageState: authFile("pa") });
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    const { rows } = await db.query(`SELECT e.id, e."defaultBufferMinutes" AS b FROM executives e JOIN executive_assignments x ON x."executiveId" = e.id JOIN "user" u ON u.id = x."userId" WHERE u.role = 'pa' AND e.name NOT LIKE 'E2E%' LIMIT 1`);
    ids.mine = rows[0].id;
    ids.buffer = String(rows[0].b);
    ids.north = await insert(`INSERT INTO venues (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [A]);
    ids.south = await insert(`INSERT INTO venues (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [B]);
    ids.other = await insert(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [`E2E Gap other ${run}`]);
    ids.a = await programme(ids.mine, `E2E gap first ${run}`, `${DAY}T09:00`, `${DAY}T10:00`, ids.north);
    ids.b = await programme(ids.mine, `E2E gap second ${run}`, `${DAY}T14:00`, `${DAY}T15:00`, ids.south);
    ids.c = await programme(ids.mine, `E2E gap third ${run}`, `${OTHER_DAY}T09:00`, `${OTHER_DAY}T10:00`, ids.south); // the way back
    ids.d = await programme(ids.mine, `E2E gap fourth ${run}`, `${OTHER_DAY}T11:00`, `${OTHER_DAY}T12:00`, ids.north);
    ids.x = await programme(ids.other, `E2E gap hidden one ${run}`, `${DAY}T09:00`, `${DAY}T10:00`, ids.north);
    ids.y = await programme(ids.other, `E2E gap hidden two ${run}`, `${DAY}T14:00`, `${DAY}T15:00`, ids.south);
  });
  test.afterAll(async () => {
    await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[])`, [[ids.a, ids.b, ids.c, ids.d, ids.x, ids.y].filter(Boolean)]);
    await db.query(`DELETE FROM venues WHERE id = ANY($1::uuid[])`, [[ids.north, ids.south].filter(Boolean)]);
    await db.query(`DELETE FROM executives WHERE id = $1`, [ids.other]);
    await db.end();
  });

  test("km and a tea break: the time is worked out, and leaving is that much earlier", async ({ page }) => {
    const { gap, popup } = await openGap(page, DAY);
    await expect(popup.getByText("Travel time not known yet")).toBeVisible();
    await popup.getByLabel("Km").fill("60");
    await expect(popup.getByText("About 1 h 30 min (at 40 km/h)")).toBeVisible();
    await popup.getByText("20 min", { exact: true }).click();
    await popup.getByLabel("Where (optional)").fill("Rest house");
    await popup.getByRole("button", { name: "Save" }).evaluate((b: HTMLButtonElement) => (b.click(), b.click()));
    await expect(popup).toBeHidden();
    const leave = new Date(Date.parse(`${DAY}T14:00Z`) - (90 + 20 + Number(ids.buffer)) * 60_000).toISOString().slice(11, 16);
    await expect(gap.locator("summary").first()).toContainText(`On time · Leave by ${leave} · Travel 1 h 30 min · Tea 20 min`);
    await expect(gap).toContainText("60 km");
    await expect(gap).toContainText("Rest house");
    expect(await routes()).toEqual([{ distanceKm: 60, minutes: null }]);
    expect(await tea(ids.a)).toEqual([{ minutes: 20, place: "Rest house" }]);
    const logged = await db.query(`SELECT action FROM audit_logs WHERE "entityId" = ANY($1) AND action IN ('route.update', 'programme.break') ORDER BY action`, [[ids.a, ids.north, ids.south]]);
    expect(logged.rows.map((r) => r.action)).toEqual(["programme.break", "route.update"]); // once each, although tapped twice
  });

  test("remembered for the way back; a typing mistake is refused; empty goes back to the estimate", async ({ page }) => {
    const { gap, popup } = await openGap(page, OTHER_DAY);
    await expect(popup.getByLabel("Km")).toHaveValue("60");
    await popup.getByLabel("Minutes").fill("5");
    await popup.getByRole("button", { name: "Save" }).click();
    await expect(popup.getByText(/faster than 130 km\/h/).first()).toBeVisible();
    expect(await routes()).toEqual([{ distanceKm: 60, minutes: null }]);
    await popup.getByLabel("Hours").fill("1");
    await popup.getByRole("button", { name: "Save" }).click();
    await expect(popup).toBeHidden();
    await expect(gap.locator("summary").first()).toContainText("Clash · Travel 1 h 5 min"); // one hour between them
    expect(await routes()).toEqual([{ distanceKm: 60, minutes: 65 }]);
    await gap.getByRole("button", { name: "Travel and tea" }).click();
    for (const l of ["Km", "Hours", "Minutes"]) await popup.getByLabel(l).fill("");
    await popup.getByRole("button", { name: "Save" }).click();
    await expect(popup).toBeHidden();
    await expect(gap.locator("summary").first()).toContainText("Travel time unknown");
    expect(await routes()).toEqual([]);
  });

  test("sent by somebody who may not, or for other places: nothing changes", async ({ page, browser }) => {
    const { popup } = await openGap(page, DAY);
    await popup.getByLabel("Km").fill("61");
    const sent = page.waitForRequest((r) => Boolean(r.headers()["next-action"]));
    await popup.getByRole("button", { name: "Save" }).click();
    const request = await sent;
    await expect(popup).toBeHidden();
    const { "next-action": action, "content-type": type, "next-router-state-tree": tree } = request.headers();
    const set = (form: string, name: string, value: string) => form.replace(new RegExp(`(name="[^"]*_${name}"\r\n\r\n)[^\r]*`), `$1${value}`);
    // A fresh copy of the form: 61 km is stored by now, so it asks for something new.
    const body = [["km", "99"], ["roadWas", "61|"], ["breakPlace", "Elsewhere"]].reduce((form, [name, value]) => set(form, name, value), request.postDataBuffer()!.toString("utf8"));
    expect(body).toContain("\r\n99\r\n");
    const send = async (who: "superadmin" | "pa" | "executive" | null, data: string, origin = process.env.E2E_BASE_URL!) => {
      const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: who ? authFile(who) : { cookies: [], origins: [] } });
      await ctx.request.post("/calendar", { headers: { "next-action": action, "content-type": type, "next-router-state-tree": tree, origin }, data: Buffer.from(data), maxRedirects: 0, failOnStatusCode: false });
      await ctx.close();
    };
    const hidden = set(body, "teaWas", "0|").replaceAll(ids.a, ids.x).replaceAll(ids.b, ids.y);
    await send("pa", hidden); // another PA's executive
    await send("pa", body.replaceAll(ids.b, ids.y)); // one of each
    await send("executive", body);
    await send(null, body);
    await send("pa", body, "https://evil.example");
    await send("pa", body.replaceAll([ids.north, ids.south].sort().join(" "), [ids.north, ids.north].join(" "))); // a page that showed other places
    expect(await routes()).toEqual([{ distanceKm: 61, minutes: null }]);
    expect(await tea(ids.a)).toEqual([{ minutes: 20, place: "Rest house" }]);
    expect(await tea(ids.x)).toEqual([]);
    // Controls: the very same copies arrive from somebody who may.
    await send("superadmin", hidden);
    expect(await tea(ids.x)).toEqual([{ minutes: 20, place: "Elsewhere" }]);
    await send("pa", body);
    expect(await routes()).toEqual([{ distanceKm: 99, minutes: null }]);
    expect(await tea(ids.a)).toEqual([{ minutes: 20, place: "Elsewhere" }]);
  });

  test("an old popup does not wipe out what somebody else typed meanwhile", async ({ page }) => {
    const stored = [await routes(), await tea(ids.a)];
    await db.query(`DELETE FROM venue_routes WHERE "venueAId" IN ($1, $2) AND "venueBId" IN ($1, $2)`, [ids.north, ids.south]);
    const { popup } = await openGap(page, DAY);
    await expect(popup.getByLabel("Km")).toHaveValue("");
    // Meanwhile somebody else types the road.
    await db.query(`INSERT INTO venue_routes (id, "venueAId", "venueBId", "distanceKm", "updatedAt") VALUES (gen_random_uuid(), $1, $2, 99, now())`, [ids.north, ids.south].sort());
    await popup.getByText("15 min", { exact: true }).click();
    await popup.getByRole("button", { name: "Save" }).click();
    await expect(popup).toBeHidden();
    expect(await routes()).toEqual(stored[0]); // not touched here, so left alone
    expect(await tea(ids.a)).toEqual([{ minutes: 15, place: "Elsewhere" }]);
    // The same thing changed by both: said, not overwritten.
    const again = await openGap(page, DAY);
    await db.query(`UPDATE programme_breaks SET minutes = 45 WHERE "programmeId" = $1`, [ids.a]);
    await again.popup.getByText("10 min", { exact: true }).click();
    await again.popup.getByLabel("Km").fill("70");
    await again.popup.getByRole("button", { name: "Save" }).click();
    await expect(again.popup.getByText(/These programmes have changed/)).toBeVisible();
    expect([await routes(), (await tea(ids.a))[0].minutes]).toEqual([stored[0], 45]); // all or nothing
    await db.query(`UPDATE programme_breaks SET minutes = 20 WHERE "programmeId" = $1`, [ids.a]);
  });

  test("a figure the map shows to be impossible is refused; a hidden programme answers like a missing one", async ({ page }) => {
    await db.query(`UPDATE venues SET latitude = 8.5241, longitude = 76.9366 WHERE id = $1`, [ids.north]);
    await db.query(`UPDATE venues SET latitude = 11.2588, longitude = 75.7804 WHERE id = $1`, [ids.south]);
    const { popup } = await openGap(page, DAY);
    await popup.getByLabel("Km").fill("4");
    await popup.getByRole("button", { name: "Save" }).click();
    await expect(popup.getByText(/On the map these places are at least \d+ km apart/).first()).toBeVisible();
    expect(await routes()).toEqual([{ distanceKm: 99, minutes: null }]);
    await db.query(`UPDATE venues SET latitude = NULL, longitude = NULL WHERE id IN ($1, $2)`, [ids.north, ids.south]);
    // The same form with ids it may not use: both answers are the same.
    for (const id of [ids.x, "00000000-0000-4000-8000-000000000000"]) {
      const { popup: p } = await openGap(page, DAY);
      await p.locator('input[name="to"]').evaluate((e: HTMLInputElement, v) => (e.value = v), id);
      await p.getByRole("button", { name: "Save" }).click();
      await expect(p.getByText(/These programmes have changed/)).toBeVisible();
    }
  });

  test("planning the journey starts from it, and never shows another executive's programme", async ({ page }) => {
    await page.goto(`/travel/new?from=${ids.a}&to=${ids.b}`);
    await expect(page.getByLabel(/^From/).first()).toHaveValue(A);
    await expect(page.getByLabel(/^Departure/).first()).toHaveValue(`${DAY}T10:20`); // after the tea break
    await expect(page.getByLabel(/^Arrival/).first()).toHaveValue(`${DAY}T12:50`); // 99 km at 40 km/h
    await page.goto(`/travel/new?from=${ids.x}&to=${ids.y}`);
    await expect(page.getByRole("heading", { name: "Plan journey" })).toBeVisible();
    await expect(page.getByLabel(/^From/).first()).toHaveValue("");
    await expect(page.getByLabel(/^Departure/).first()).toHaveValue("");
  });

  test("in Malayalam; an executive sees the times but cannot set them", async ({ page, context, browser }) => {
    await context.addCookies([{ name: "es-lang", value: "ml", url: process.env.E2E_BASE_URL! }]);
    const { gap, popup } = await openGap(page, DAY, "യാത്ര, ചായ", /യാത്ര/);
    await expect(popup.getByText("രണ്ടു പരിപാടികൾക്കിടയിൽ")).toBeVisible();
    await expect(gap.locator("summary").first()).toContainText("ചായ 20 മിനിറ്റ്");
    const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("executive") });
    const p = await ctx.newPage();
    await p.goto(`/calendar?view=day&date=${DAY}`);
    await expect(p.getByRole("main")).toContainText("Tea 20 min");
    await expect(p.getByRole("button", { name: "Travel and tea" })).toHaveCount(0);
    await ctx.close();
  });
});
