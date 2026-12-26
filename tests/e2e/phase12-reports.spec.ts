import { inflateRawSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// Phase 12 (REBUILD.md 3 and 14): the one Report page: day sheet, programmes, fund, answer times;
// month / year / term; PDF (the browser's print) and Excel. A private programme is in none of it, and
// no phone number or ticket number is in any file. Test rows are written into the test database
// only, in months nobody uses, and taken away again.

const tag = Math.random().toString(36).slice(2, 8);
const T = `E2E Report ${tag}`;
const DAY = "2031-06-10";
const MONTH_AT = "2031-06-15";
// Further off than the days other tests pick, so none of their alerts is in this month.
const ALERT_AT = "2038-07-15";
const SECRET_PHONE = "9876500011";
const SECRET_TICKET = `PNR-${tag}-SECRET`;

const ist = (day: string, time: string) => `(($1::date + '${time}'::time) AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'UTC'`.replace("$1", `'${day}'`);

async function programme(title: string, kind: string, status: string, day = DAY, from = "10:00", to = "11:00", placeId: string | null = null, phone: string | null = null) {
  return (
    await query<{ id: string }>(
      `INSERT INTO "programmes" ("id","title","kind","status","startsAt","endsAt","placeId","contactPhoneSealed","updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, ${ist(day, from)}, ${ist(day, to)}, $4::uuid, $5, now()) RETURNING "id"`,
      [title, kind, status, placeId, phone],
    )
  )[0].id;
}

/** Reads a zip made by the app back into its files. */
function unzip(buf: Buffer): Map<string, string> {
  const out = new Map<string, string>();
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    out.set(name, inflateRawSync(buf.subarray(start, start + size)).toString("utf8"));
    p += 46 + nameLen;
  }
  return out;
}

async function download(page: Page, path: string) {
  const res = await page.request.get(path);
  expect(res.status(), path).toBe(200);
  expect(res.headers()["content-type"]).toContain("spreadsheetml");
  expect(res.headers()["content-disposition"]).toMatch(/^attachment; filename="report-[a-z]+-[0-9_-]+\.xlsx"$/);
  const body = await res.body();
  expect(body.subarray(0, 2).toString()).toBe("PK");
  return [...unzip(body).entries()].filter(([k]) => k.startsWith("xl/worksheets/")).map(([, v]) => v).join("\n");
}

async function clean() {
  await query(`DELETE FROM "alerts" WHERE "key" LIKE $1`, [`e2e-report:${tag}:%`]);
  await query(`DELETE FROM "programmes" WHERE "title" LIKE $1`, [`${T}%`]);
  await query(`DELETE FROM "people" WHERE "name" LIKE $1`, [`${T}%`]);
  await query(`DELETE FROM "places" WHERE "name" LIKE $1`, [`${T}%`]);
}

const wipe = clean;
test.beforeAll(clean);
test.afterAll(clean);

test("the list: five reports, three periods, PDF and Excel on each; 44 px targets; no sideways scroll", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto("/more");
  await page.getByRole("link", { name: /Report/ }).first().click();
  await expect(page).toHaveURL(/\/reports$/);
  await expect(page.getByRole("heading", { name: "Report", level: 1 })).toBeVisible();
  for (const title of ["Day sheet", "Programmes", "Fund", "On time", "Answer times"]) await expect(page.locator(".rep-card").filter({ hasText: title }).first()).toBeVisible();
  await expect(page.locator(".rep-card")).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Measured until the page has come to rest: while it slides in, a height can read 43.99.
  const small = () => page.locator(".rep-card a, .rep-card button, .chips a, .rep-when a").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44).map((e) => e.textContent));
  await expect.poll(small).toEqual([]);

  await expect(page.getByRole("link", { name: "Programmes: save as PDF" })).toHaveAttribute("href", /r=programmes.*print=1|print=1.*r=programmes/);
  await expect(page.getByRole("link", { name: "Fund: download Excel" })).toHaveAttribute("href", /^\/api\/reports\?r=funds/);

  const was = await page.locator(".rep-when b").innerText();
  await page.getByRole("link", { name: "Earlier" }).click();
  await expect(page.locator(".rep-when b")).not.toHaveText(was);
  await page.locator(".chips").getByRole("link", { name: "Year" }).click();
  await expect(page).toHaveURL(/p=year/);
  await expect(page.locator(".rep-when b")).toContainText("(April to March)");
  await page.locator(".chips").getByRole("link", { name: "Term" }).click();
  await expect(page).toHaveURL(/p=term/);
  await expect(page.locator(".rep-when b")).toContainText("–");
  await expect(page.getByRole("link", { name: "Earlier" })).toHaveCount(0);
  clean();
});

test("day sheet: programmes, travel and people; a private programme, phone and ticket are nowhere", async ({ browser }) => {
  test.setTimeout(300_000);
  const place = (await query<{ id: string }>(`INSERT INTO "places" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [`${T} hall`]))[0].id;
  const open = await programme(`${T} open`, "official", "planned", DAY, "10:00", "11:00", place, "SEALED-PHONE-VALUE");
  const secret = await programme(`${T} secret`, "private", "planned", DAY, "12:00", "13:00");
  const driver = (await query<{ id: string }>(`INSERT INTO "people" ("id","name","role","updatedAt") VALUES (gen_random_uuid(), $1, 'driver', now()) RETURNING "id"`, [`${T} driver`]))[0].id;
  const along = (await query<{ id: string }>(`INSERT INTO "people" ("id","name","role","updatedAt") VALUES (gen_random_uuid(), $1, 'gunman', now()) RETURNING "id"`, [`${T} guard`]))[0].id;
  for (const [pid, kmValue] of [[open, 42], [secret, 7]] as const) {
    const trip = (await query<{ id: string }>(`INSERT INTO "trips" ("id","programmeId","driverId","ownKm","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3, now()) RETURNING "id"`, [pid, driver, kmValue]))[0].id;
    await query(`INSERT INTO "trip_people" ("tripId","personId") VALUES ($1::uuid, $2::uuid)`, [trip, along]);
    await query(
      `INSERT INTO "trip_legs" ("id","tripId","position","mode","fromText","toText","departsAt","arrivesAt","carrier","ticketSealed","pickupPhoneSealed","pickupName","updatedAt")
       VALUES (gen_random_uuid(), $1::uuid, 1, 'flight', 'Kochi', 'Delhi', ${ist(DAY, "06:00")}, ${ist(DAY, "09:00")}, '6E 2131', $2, $3, $4, now())`,
      [trip, SECRET_TICKET, SECRET_PHONE, `${T} pickup`],
    );
  }

  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto(`/reports?r=day&d=${DAY}`);
  await expect(page.getByRole("heading", { name: "Day sheet", level: 1 })).toBeVisible();
  await expect(page.locator(".rep-item")).toHaveCount(1);
  const sheet = page.locator(".rep-item").first();
  await expect(sheet).toContainText(`${T} open`);
  await expect(sheet).toContainText(`${T} hall`);
  await expect(sheet).toContainText(`${T} driver`);
  await expect(sheet).toContainText(`${T} guard`);
  await expect(sheet).toContainText("6E 2131");
  await expect(sheet).toContainText("Kochi → Delhi");
  await expect(sheet).toContainText("Upcoming");
  await expect(page.locator(".rep-rows")).toContainText(`${T} driver`);
  const text = await page.locator("body").innerText();
  for (const bad of ["secret", SECRET_PHONE, SECRET_TICKET, "SEALED"]) expect(text, bad).not.toContain(bad);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const xlsx = await download(page, `/api/reports?r=day&d=${DAY}`);
  expect(xlsx).toContain(`${T} open`);
  expect(xlsx).toContain(`${T} driver`);
  for (const bad of [`${T} secret`, SECRET_PHONE, SECRET_TICKET, "SEALED"]) expect(xlsx, bad).not.toContain(bad);

  // The day with nothing on it says so.
  await page.goto(`/reports?r=day&d=2031-06-11`);
  await expect(page.locator(".rep-empty").first()).toContainText("No programme on this day.");
  clean();
});

test("programmes: counts by status and type; private ones are not even counted", async ({ browser }) => {
  test.setTimeout(300_000);
  // The day sheet's own programme is in the same month.
  await wipe();
  const place = (await query<{ id: string }>(`INSERT INTO "places" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [`${T} stage`]))[0].id;
  await programme(`${T} a`, "official", "attended", "2031-06-02", "10:00", "11:00", place);
  await programme(`${T} b`, "wedding", "attended", "2031-06-03", "10:00", "11:00", place);
  await programme(`${T} c`, "wedding", "cancelled", "2031-06-04");
  await programme(`${T} d`, "function", "planned", "2031-06-05");
  await programme(`${T} hidden attended`, "private", "attended", "2031-06-06", "10:00", "11:00", place);
  await programme(`${T} hidden planned`, "private", "planned", "2031-06-07");
  const open = (await query<{ n: string }>(`SELECT count(*) AS n FROM "programmes" WHERE "startsAt" >= '2031-05-31T18:30:00' AND "startsAt" < '2031-06-30T18:30:00' AND "kind" <> 'private' AND ("invitation" IS NULL OR "invitation" = 'accepted')`))[0].n;
  expect(Number(open)).toBe(4);

  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto(`/reports?r=programmes&at=${MONTH_AT}`);
  await expect(page.getByRole("heading", { name: "Programmes", level: 1 })).toBeVisible();
  const row = (label: string) => page.locator(".rep-row").filter({ hasText: new RegExp(`^${label}`) }).first().locator("b");
  await expect(row("Programmes")).toHaveText("4");
  await expect(row("Attended")).toHaveText("2");
  await expect(row("Cancelled")).toHaveText("1");
  await expect(row("Upcoming")).toHaveText("1");
  await expect(row("Places attended")).toHaveText("1");
  await expect(page.locator(".rep-row").filter({ hasText: "Wedding" })).toContainText("1 attended of 2");
  await expect(page.getByText(`${T} stage`, { exact: true })).toBeVisible();
  const text = await page.locator("body").innerText();
  expect(text).not.toContain("hidden");
  expect(text).not.toMatch(/Private/);

  const xlsx = await download(page, `/api/reports?r=programmes&at=${MONTH_AT}`);
  expect(xlsx).toContain(`${T} a`);
  expect(xlsx).not.toContain("hidden");
  clean();
});

test("fund: the same figures as the fund page", async ({ browser }) => {
  test.setTimeout(300_000);
  const funds = Number((await query<{ n: string }>(`SELECT count(*) AS n FROM "funds" WHERE "active"`))[0].n);
  test.skip(funds === 0, "the test database has no fund");
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto("/fund");
  const spent = await page.locator(".fund-kv .st-done b").first().innerText();
  const needed = await page.locator(".fund-kv .st-next b").first().innerText();
  await page.goto("/reports?r=funds&p=year");
  const section = page.locator(".rep-fund").first();
  await expect(section.locator(".rep-row").filter({ hasText: /^Spent/ }).locator("b")).toHaveText(spent);
  await expect(section.locator(".rep-row").filter({ hasText: /^Still needed/ }).locator("b")).toHaveText(needed);
  await expect(page.locator(".note").filter({ hasText: "Fund amounts are for the year" })).toBeVisible();
  await page.goto("/reports?r=funds&p=term");
  await expect(page.locator(".rep-fund").first()).toBeVisible();
  await expect(page.locator(".note").filter({ hasText: "Fund amounts are for the year" })).toHaveCount(0);
  const xlsx = await download(page, "/api/reports?r=funds&p=year");
  expect(xlsx).toContain("<sheetData>");
  expect(await page.locator("body").innerText()).not.toMatch(/balance|MP\b|MLA/i);
  clean();
});

test("answer times: how fast alerts were answered; an alert about a private programme is not counted", async ({ browser }) => {
  test.setTimeout(300_000);
  const user = (await query<{ id: string }>(`SELECT "id" FROM "user" LIMIT 1`))[0].id;
  const secret = await programme(`${T} secret alert`, "private", "planned", ALERT_AT);
  const send = async (n: number, kind: string, programmeId: string | null, minutes: number | null, via: string | null) => {
    const id = (
      await query<{ id: string }>(
        `INSERT INTO "alerts" ("id","key","kind","programmeId","facts","sendFrom","expiresAt","state","answer","answeredAt","answeredVia")
         VALUES (gen_random_uuid(), $1, $2, $3::uuid, '{}'::jsonb, ${ist(ALERT_AT, "09:00")}, ${ist(ALERT_AT, "23:00")}, $4, $5, ${minutes === null ? "NULL" : `${ist(ALERT_AT, "09:00")} + ($7::int * interval '1 minute')`}, $6) RETURNING "id"`,
        [`e2e-report:${tag}:${n}`, kind, programmeId, minutes === null ? "open" : "answered", minutes === null ? null : "left", via, ...(minutes === null ? [] : [minutes])],
      )
    )[0].id;
    await query(`INSERT INTO "alert_deliveries" ("id","alertId","userId","sendFrom","sentAt") VALUES (gen_random_uuid(), $1::uuid, $2, ${ist(ALERT_AT, "09:00")}, ${ist(ALERT_AT, "09:00")})`, [id, user]);
  };
  await send(1, "leftYet", null, 3, "telegram");
  await send(2, "leftYet", null, 9, "app");
  await send(3, "leftYet", null, null, null);
  await send(4, "leftYet", secret, 1, "telegram");
  // A private programme that was deleted: its alert is still not counted.
  const goneOne = await programme(`${T} gone`, "private", "planned", ALERT_AT);
  await send(5, "leftYet", goneOne, 1, "telegram");
  await query(`DELETE FROM "programmes" WHERE "id" = $1::uuid`, [goneOne]);

  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto(`/reports?r=answers&at=${ALERT_AT}`);
  await expect(page.getByRole("heading", { name: "Answer times", level: 1 })).toBeVisible();
  const row = (label: string) => page.locator(".rep-row").filter({ hasText: new RegExp(`^${label}`) }).first().locator("b");
  await expect(row("Alerts that asked for an answer")).toHaveText("3");
  await expect(row("Answered")).toHaveText("2");
  await expect(row("Still waiting")).toHaveText("1");
  await expect(row("Usual time to answer")).toHaveText("6 min");
  await expect(row("Fastest")).toHaveText("3 min");
  await expect(page.locator(".rep-row").filter({ hasText: /^Telegram/ })).toContainText("1 · 3 min");
  await expect(page.locator(".rep-row").filter({ hasText: "Left yet?" })).toContainText("2/3");
  const xlsx = await download(page, `/api/reports?r=answers&at=${ALERT_AT}`);
  expect(xlsx).toContain("6 min");

  await page.goto("/reports?r=answers&at=2031-09-15");
  await expect(page.locator(".rep-empty")).toContainText("No alert asked for an answer");
  clean();
});

test("PDF: the print window opens once, the menu and buttons are hidden when printing; Malayalam works", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.addInitScript(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => void ((window as unknown as { printed: number }).printed += 1);
  });
  await page.goto(`/reports?r=programmes&at=${MONTH_AT}&print=1`);
  await expect(page.getByRole("heading", { name: "Programmes", level: 1 })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  expect(new URL(page.url()).searchParams.has("print")).toBe(false);

  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".main-nav")).toBeHidden();
  await expect(page.locator(".page-head")).toBeHidden();
  await expect(page.locator(".rep-noprint").first()).toBeHidden();
  await expect(page.locator(".rep-title h2")).toBeVisible();
  await expect(page.locator(".rep-made")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await expect(page.locator(".rep-noprint").first()).toBeVisible();

  await page.context().addCookies([{ name: "es-lang", value: "ml", url: new URL(page.url()).origin }]);
  await page.goto("/reports");
  await expect(page.getByRole("heading", { name: "റിപ്പോർട്ട്", level: 1 })).toBeVisible();
  for (const w of ["ദിവസ ഷീറ്റ്", "പരിപാടികൾ", "ഫണ്ട്", "മറുപടി സമയം"]) await expect(page.locator(".rep-card").filter({ hasText: w }).first()).toBeVisible();
  expect(await page.locator("body").innerText()).not.toMatch(/\bMP\b|\bMLA\b/);
  await page.context().addCookies([{ name: "es-lang", value: "en", url: new URL(page.url()).origin }]);
  clean();
});

test("attacks: no login, bad parameters, bad day, nothing but the file leaves", async ({ browser, request }) => {
  test.setTimeout(300_000);
  expect((await request.get("/api/reports?r=day")).status()).toBe(401);
  const page = await signedInPage(browser, "two");
  for (const bad of ["", "?r=../../etc/passwd", "?r=day&d=2031-02-31", "?r=day&d=x", "?r=programmes&p=week", "?r=funds&at=1999-01-01", "?r=answers&print=yes", `?r=day%00&d=${DAY}`, "?r=day&d=2031-06-10'%20OR%201=1--"]) {
    const res = await page.request.get(`/api/reports${bad}`);
    expect(res.status(), bad).toBe(400);
    expect(await res.text(), bad).not.toMatch(/at \w+|prisma|stack/i);
  }
  // A good request still works for a second login (every office login sees the same).
  expect((await page.request.get(`/api/reports?r=day&d=${DAY}`)).status()).toBe(200);
  // The page itself drops a bad value and still opens.
  await page.goto("/reports?r=nonsense&p=week&at=nope");
  await expect(page.locator(".rep-card")).toHaveCount(5);
});
