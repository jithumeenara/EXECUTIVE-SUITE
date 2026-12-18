import { inflateRawSync } from "node:zlib";
import { expect, test, type APIResponse, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, envValue, freshIp, strongPassword } from "./helpers";

// The reports: every page opens in both languages, the filters narrow the list, the downloads hold
// exactly the filtered rows, and nobody outside the office (or outside their executives) gets in.
const run = Date.now();
const FROM = "2027-09-01";
const TO = "2027-10-31";
const MONTH = "2027-09";
const ALPHA = `E2E Rpt Alpha ${run}`;
const BETA = `E2E Rpt Beta ${run}`;
const GAMMA = `E2E Rpt Gamma ${run}`;
const HALL = `E2E Rpt Hall ${run}`;
const STAFF_LOGIN = `e2e-rpt-${run}`;
const staffPassword = strongPassword();
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

let db: pg.Client;
let mine: string;
let other: string;
let paUser: string;
let driverId: string;
let staffDriver: string;
let staffUser: string | undefined;
const programmeIds: string[] = [];
const insert = async (sql: string, values: unknown[]) => (await db.query(`${sql} RETURNING id`, values)).rows[0].id as string;

/** The text of one file inside an .xlsx (a zip written with known sizes). */
function zipEntry(buf: Buffer, name: string): string {
  for (let i = 0; i + 30 < buf.length; ) {
    if (buf.readUInt32LE(i) !== 0x04034b50) break;
    const method = buf.readUInt16LE(i + 8);
    const size = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extraLen = buf.readUInt16LE(i + 28);
    const start = i + 30 + nameLen + extraLen;
    if (buf.subarray(i + 30, i + 30 + nameLen).toString() === name) {
      const data = buf.subarray(start, start + size);
      return (method === 8 ? inflateRawSync(data) : data).toString("utf8");
    }
    i = start + size;
  }
  throw new Error(`${name} not in the file`);
}
const csvRows = (text: string) => text.replace(/^﻿/, "").split("\r\n").filter(Boolean).slice(1);
const query = (extra: string) => `/api/reports/programmes?exec=${mine}&from=${FROM}&to=${TO}${extra}`;

test.describe("reports", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    const row = (await db.query(`SELECT e.id, u.id AS uid FROM executives e JOIN executive_assignments x ON x."executiveId" = e.id JOIN "user" u ON u.id = x."userId" WHERE u.email = 'pa@demo.local' AND e.name NOT LIKE 'E2E%' LIMIT 1`)).rows[0];
    mine = row.id;
    paUser = row.uid;
    other = await insert(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [`E2E Rpt Other ${run}`]);
    const venue = await insert(`INSERT INTO venues (id, name, district, "updatedAt") VALUES (gen_random_uuid(), $1, 'E2E Rpt District', now())`, [HALL]);
    const venue2 = await insert(`INSERT INTO venues (id, name, district, "updatedAt") VALUES (gen_random_uuid(), $1, 'E2E Rpt Wayanad', now())`, [`E2E Rpt Other Hall ${run}`]);
    const programme = async (title: string, day: string, status: string, venueId: string | null) =>
      insert(`INSERT INTO programmes (id, "executiveId", title, "venueId", "officialStart", "officialEnd", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6::"ProgrammeStatus", now())`, [mine, title, venueId, `${day}T04:00:00Z`, `${day}T05:00:00Z`, status]);
    const alpha = await programme(ALPHA, "2027-09-10", "COMPLETED", venue);
    programmeIds.push(alpha, await programme(BETA, "2027-09-12", "CANCELLED", venue2), await programme(GAMMA, "2027-10-03", "PLANNED", null));
    // Started 20 minutes late, then ran over by 15 minutes.
    await db.query(`INSERT INTO programme_status_events (id, "programmeId", "toStatus", minutes) VALUES (gen_random_uuid(), $1, 'ONGOING'::"ProgrammeStatus", NULL)`, [alpha]);
    await db.query(`UPDATE programme_status_events SET "createdAt" = $2 WHERE "programmeId" = $1`, [alpha, "2027-09-10T04:20:00Z"]);
    await db.query(`INSERT INTO programme_status_events (id, "programmeId", "toStatus", minutes, "createdAt") VALUES (gen_random_uuid(), $1, 'ONGOING'::"ProgrammeStatus", 15, $2)`, [alpha, "2027-09-10T04:50:00Z"]);
    // One trip that left 30 minutes late.
    const journey = await insert(`INSERT INTO journeys (id, "executiveId", origin, destination, "plannedDeparture", "plannedArrival", "actualDeparture", "updatedAt") VALUES (gen_random_uuid(), $1, 'A', 'B', $2, $3, $4, now())`, [mine, "2027-09-10T02:00:00Z", "2027-09-10T03:00:00Z", "2027-09-10T02:30:00Z"]);
    await db.query(`INSERT INTO journey_segments (id, "journeyId", position, mode, "fromPlace", "toPlace", "departAt", "arriveAt", "updatedAt") VALUES (gen_random_uuid(), $1, 1, 'TRAIN', 'A', 'B', $2, $3, now())`, [journey, "2027-09-10T02:00:00Z", "2027-09-10T03:00:00Z"]);
    // Expenses: 123.45 approved fuel, and one waiting (never counted).
    for (const [paise, status] of [[12345, "APPROVED"], [99900, "PENDING"]] as const) {
      await db.query(`INSERT INTO expenses (id, "executiveId", "amountPaise", "spentOn", category, description, status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, '2027-09-05', 'FUEL'::"ExpenseCategory", $3, $4::"ExpenseStatus", now())`, [mine, paise, `E2E Rpt ${run}`, status]);
    }
    // An answer of 7 minutes.
    driverId = await insert(`INSERT INTO drivers (id, name, "isDriver", "updatedAt") VALUES (gen_random_uuid(), $1, true, now())`, [`E2E Rpt Driver ${run}`]);
    await db.query(`INSERT INTO prompt_answers (id, "executiveId", kind, "driverId", "askedAt", "answeredAt") VALUES (gen_random_uuid(), $1, 'over', $2, $3, $4)`, [mine, driverId, "2027-09-10T05:00:00Z", "2027-09-10T05:07:00Z"]);
    // A change request decided after 90 minutes.
    await db.query(`INSERT INTO programme_change_requests (id, "programmeId", kind, status, before, reason, "requestedById", "decidedById", "decidedAt", "createdAt") VALUES (gen_random_uuid(), $1, 'CANCEL'::"ChangeRequestKind", 'APPROVED'::"ChangeRequestStatus", '{}'::jsonb, 'E2E', $2, $2, $3, $4)`, [alpha, paUser, "2027-09-11T07:30:00Z", "2027-09-11T06:00:00Z"]);
  });

  test.afterAll(async () => {
    await db.query(`DELETE FROM programme_change_requests WHERE "programmeId" = ANY($1::uuid[])`, [programmeIds]);
    await db.query(`DELETE FROM expenses WHERE "executiveId" = $1 AND description = $2`, [mine, `E2E Rpt ${run}`]);
    await db.query(`DELETE FROM journeys WHERE "executiveId" = $1 AND "plannedDeparture" = $2`, [mine, "2027-09-10T02:00:00Z"]);
    await db.query(`DELETE FROM prompt_answers WHERE "driverId" = $1`, [driverId]);
    await db.query(`DELETE FROM programmes WHERE id = ANY($1::uuid[])`, [programmeIds]);
    await db.query(`DELETE FROM venues WHERE name LIKE $1`, [`E2E Rpt % ${run}`]);
    await db.query(`DELETE FROM drivers WHERE id = ANY($1::uuid[])`, [[driverId, staffDriver].filter(Boolean)]);
    if (staffUser) await db.query(`DELETE FROM "user" WHERE id = $1`, [staffUser]);
    await db.query(`DELETE FROM executives WHERE id = $1`, [other]);
    await db.end();
  });

  test.describe("a PA", () => {
    test.use({ storageState: authFile("pa") });

    const pages: [string, string, string, string][] = [
      [`/reports?exec=${"MINE"}&month=${MONTH}`, "Reports", "റിപ്പോർട്ടുകൾ", "Programmes per month"],
      [`/reports/programmes?exec=MINE&from=${FROM}&to=${TO}`, "Programme history", "പരിപാടികളുടെ ചരിത്രം", ALPHA],
      [`/reports/travel?exec=MINE&month=${MONTH}`, "Travel and delays", "യാത്രയും വൈകലും", "Programmes that started late"],
      [`/reports/expenses?exec=MINE&month=${MONTH}`, "Expenses", "ചെലവുകൾ", "By category"],
      [`/reports/answers?exec=MINE&month=${MONTH}`, "Answer times", "മറുപടി സമയം", "Change requests"],
      [`/reports/day?exec=MINE&date=2027-09-10`, "Day report", "ദിവസ റിപ്പോർട്ട്", ALPHA],
    ];
    for (const lang of ["en", "ml"] as const) {
      test(`every report opens without a console error (${lang})`, async ({ page, context, baseURL }) => {
        await context.addCookies([{ name: "es-lang", value: lang, url: baseURL! }]);
        const errors: string[] = [];
        page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
        page.on("pageerror", (e) => errors.push(e.message));
        for (const [path, en, ml, text] of pages) {
          await page.goto(path.replace("MINE", mine));
          await expect(page.getByRole("heading", { level: 1, name: lang === "en" ? en : ml })).toBeVisible();
          if (lang === "en") await expect(page.getByText(text).first()).toBeVisible();
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        }
        expect(errors).toEqual([]);
      });
    }

    test("the figures come from the right rows", async ({ page }) => {
      await page.goto(`/reports/expenses?exec=${mine}&month=${MONTH}`);
      await expect(page.getByText("₹123.45").first()).toBeVisible();
      await expect(page.getByText("1 waiting for approval, not counted in these totals.")).toBeVisible();
      await expect(page.getByText("₹999")).toHaveCount(0);
      await page.goto(`/reports/travel?exec=${mine}&month=${MONTH}`);
      await expect(page.getByText("30 min").first()).toBeVisible();
      await expect(page.getByText(ALPHA)).toBeVisible();
      await expect(page.getByText("20 min late")).toBeVisible();
      await page.goto(`/reports/answers?exec=${mine}&month=${MONTH}`);
      await expect(page.getByText(`E2E Rpt Driver ${run} · Is it over?`)).toBeVisible();
      await expect(page.getByText("7 min").first()).toBeVisible();
      await expect(page.getByText("1 h 30 min").first()).toBeVisible();
      await page.goto(`/reports/answers?exec=${mine}&month=2027-02`);
      await expect(page.getByText("No answers recorded this month.")).toBeVisible();
    });

    test("the filters narrow the list", async ({ page }) => {
      await page.goto(`/reports/programmes?exec=${mine}&from=${FROM}&to=${TO}`);
      for (const t of [ALPHA, BETA, GAMMA]) await expect(page.getByText(t)).toBeVisible();
      await expect(page.getByText("+15 min")).toBeVisible();
      await page.getByRole("checkbox", { name: "Cancelled" }).check();
      await page.getByRole("button", { name: "Show" }).click();
      await expect(page.getByText(BETA)).toBeVisible();
      await expect(page.getByText(ALPHA)).toHaveCount(0);
      await page.goto(`/reports/programmes?exec=${mine}&from=${FROM}&to=${TO}&q=${encodeURIComponent(HALL)}`);
      await expect(page.getByText(ALPHA)).toBeVisible();
      await expect(page.getByText(BETA)).toHaveCount(0);
      await page.goto(`/reports/programmes?exec=${mine}&from=2027-09-01&to=2027-09-30`);
      await expect(page.getByText(GAMMA)).toHaveCount(0);
      await page.goto(`/reports/programmes?exec=${mine}&from=${FROM}&to=${TO}&q=${encodeURIComponent(`nothing like this ${run}`)}`);
      await expect(page.getByText("No programmes match these filters.")).toBeVisible();
      await page.goto(`/reports/programmes?exec=${mine}&from=2027-10-31&to=2027-09-01`);
      await expect(page.getByText("The first day cannot be after the last day.")).toBeVisible();
    });

    test("CSV and Excel hold exactly the filtered rows", async ({ request }) => {
      const all = await request.get(query("&format=csv"));
      expect(all.status()).toBe(200);
      expect(all.headers()["content-type"]).toContain("text/csv");
      expect(all.headers()["cache-control"]).toContain("no-store");
      expect(all.headers()["content-disposition"]).toMatch(/^attachment; filename="[\x20-\x7e]+\.csv"$/);
      const text = await all.text();
      for (const t of [ALPHA, BETA, GAMMA]) expect(text).toContain(t);
      expect(text.split("\r\n")[0]).toContain("Minutes added");
      expect(csvRows(text).find((r) => r.includes(ALPHA))).toMatch(/,15$/);

      const cancelled = await (await request.get(query("&status=CANCELLED&format=csv"))).text();
      expect(cancelled).toContain(BETA);
      expect(cancelled).not.toContain(ALPHA);
      for (const r of csvRows(cancelled)) expect(r).toContain("Cancelled");

      const byPlace = await (await request.get(query(`&q=${encodeURIComponent(HALL)}&format=csv`))).text();
      expect(csvRows(byPlace)).toHaveLength(1);
      expect(byPlace).toContain(ALPHA);

      // The older call with a month still works.
      const month = await request.get(`/api/reports/programmes?month=${MONTH}&exec=${mine}`);
      expect(month.status()).toBe(200);
      const monthText = await month.text();
      expect(monthText).toContain(ALPHA);
      expect(monthText).not.toContain(GAMMA);

      const xlsx = await request.get(query(`&q=${encodeURIComponent(HALL)}&format=xlsx`));
      expect(xlsx.status()).toBe(200);
      expect(xlsx.headers()["content-type"]).toBe(XLSX);
      expect(xlsx.headers()["content-disposition"]).toMatch(/^attachment; filename="[\x20-\x7e]+\.xlsx"$/);
      const sheet = zipEntry(await xlsx.body(), "xl/worksheets/sheet1.xml");
      expect(sheet).toContain(ALPHA);
      expect(sheet).not.toContain(BETA);
      expect(sheet.match(/<row /g)).toHaveLength(2);

      const expenses = await request.get(`/api/reports/expenses?month=${MONTH}&exec=${mine}&format=csv`);
      expect(expenses.status()).toBe(200);
      expect(await expenses.text()).toContain("FUEL,1,123.45");
      const expensesXlsx = await request.get(`/api/reports/expenses?month=${MONTH}&exec=${mine}&format=xlsx`);
      expect(expensesXlsx.headers()["content-type"]).toBe(XLSX);
    });

    test("every download is recorded without phone numbers", async ({ request }) => {
      const before = (await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'report.export' AND "entityId" = $1`, [mine])).rows[0].n;
      expect((await request.get(query("&format=csv"))).status()).toBe(200);
      const after = await db.query(`SELECT summary FROM audit_logs WHERE action = 'report.export' AND "entityId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [mine]);
      expect((await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'report.export' AND "entityId" = $1`, [mine])).rows[0].n).toBe(before + 1);
      expect(after.rows[0].summary).toContain(`${FROM} to ${TO}`);
      expect(after.rows[0].summary).not.toMatch(/\d{8,}/);
    });

    test("another executive, bad dates and bad options are refused", async ({ request }) => {
      expect((await request.get(`/api/reports/programmes?exec=${other}&from=${FROM}&to=${TO}`)).status()).toBe(403);
      expect((await request.get(`/api/reports/expenses?exec=${other}&month=${MONTH}`)).status()).toBe(403);
      const bad = [
        `exec=${mine}&from=2027-13-40&to=${TO}`,
        `exec=${mine}&from=${TO}&to=${FROM}`,
        `exec=${mine}&from=2026-01-01&to=2027-12-31`,
        `exec=${mine}&from=${FROM}`,
        `exec=${mine}&from=${FROM}&to=${TO}&status=NOPE`,
        `exec=${mine}&from=${FROM}&to=${TO}&format=pdf`,
        `exec=not-an-id&from=${FROM}&to=${TO}`,
        `exec=${mine}&month=2027-13`,
        `exec=${mine}&month=garbage`,
      ];
      for (const q of bad) {
        const res = await request.get(`/api/reports/programmes?${q}`);
        expect(res.status(), q).toBe(400);
        expect(res.headers()["content-type"]).toContain("application/json");
      }
      expect((await request.get(`/api/reports/expenses?exec=${mine}&month=2027-13`)).status()).toBe(400);
    });

    test("a bad date in the address shows a message, not an error page", async ({ page }) => {
      await page.goto(`/reports/programmes?exec=${mine}&from=nonsense&to=${TO}`);
      await expect(page.getByText("Choose valid days.")).toBeVisible();
    });
  });

  test.describe("others", () => {
    test("no login: no file", async ({ request }) => {
      const res = await request.get(query("&format=csv"), { maxRedirects: 0 });
      expect([301, 302, 303, 307, 308, 401, 403]).toContain(res.status());
      expect(res.headers()["content-type"] ?? "").not.toContain("text/csv");
    });

    test.describe("an executive", () => {
      test.use({ storageState: authFile("executive") });
      test("is refused the files and the pages", async ({ request, page }) => {
        for (const url of [query("&format=csv"), query("&format=xlsx"), `/api/reports/expenses?exec=${mine}&month=${MONTH}`]) expect((await request.get(url)).status()).toBe(403);
        await page.goto(`/reports/programmes?exec=${mine}&from=${FROM}&to=${TO}`);
        await expect(page.getByRole("heading", { level: 1, name: "Programme history" })).toHaveCount(0);
        await expect(page.getByText(ALPHA)).toHaveCount(0);
      });
    });

    test("a staff login is refused the files and the pages", async ({ browser }) => {
      staffDriver = (await db.query(`INSERT INTO drivers (id, name, "categoryId", "isDriver", "updatedAt") VALUES (gen_random_uuid(), $1, (SELECT id FROM staff_categories WHERE name = 'Driver'), true, now()) RETURNING id`, [`E2E Rpt Staff ${run}`])).rows[0].id;
      const admin = await browser.newContext({ storageState: authFile("superadmin") });
      const a = await admin.newPage();
      await a.goto(`/settings/staff/${staffDriver}`);
      await a.getByRole("button", { name: "Give a login" }).click();
      const dialog = a.getByRole("dialog");
      await dialog.getByLabel("User name or email").fill(STAFF_LOGIN);
      await dialog.getByLabel("First password").fill(staffPassword);
      // This file adds a second executive, so none is ticked by itself: choose the demo one.
      await dialog.locator(`input[name="executiveIds"][value="${mine}"]`).check();
      await dialog.getByRole("button", { name: "Give login" }).click();
      await expect(a.getByText(`Signs in as ${STAFF_LOGIN}`)).toBeVisible();
      staffUser = (await db.query(`SELECT "userId" AS id FROM drivers WHERE id = $1`, [staffDriver])).rows[0].id;
      await admin.close();

      const ctx = await browser.newContext();
      const page: Page = await ctx.newPage();
      await page.setExtraHTTPHeaders(freshIp());
      await page.goto("/login");
      await page.getByLabel("Email or user name").fill(STAFF_LOGIN);
      await page.getByLabel("Password").fill(staffPassword);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("heading", { level: 1, name: /Good (morning|afternoon|evening)/ })).toBeVisible();
      const results: APIResponse[] = [];
      for (const url of [query("&format=csv"), query("&format=xlsx"), `/api/reports/expenses?exec=${mine}&month=${MONTH}`]) results.push(await ctx.request.get(url));
      for (const r of results) expect(r.status()).toBe(403);
      await page.goto(`/reports/programmes?exec=${mine}&from=${FROM}&to=${TO}`);
      await expect(page.getByText(ALPHA)).toHaveCount(0);
      await ctx.close();
    });
  });
});
