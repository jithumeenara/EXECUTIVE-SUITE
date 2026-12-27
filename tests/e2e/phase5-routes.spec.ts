import { expect, test } from "@playwright/test";
import { noConsoleErrors, openKey, query, signedInPage } from "./helpers";

// Road km from Google Routes API (the test server's fake Google answers 54.3 km, 85 min): the
// Global Admin saves the key in System; a page reads only what is kept and asks Google after it
// has answered; the next look shows Google's km. The key is never shown, logged or audited; a
// refused key stops the calls; the office login cannot open System. e2e database only.

const tag = Math.random().toString(36).slice(2, 8);
const ist = (o: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + o * 86_400_000));
const row = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => query<T>(sql, p);
const lat = () => 9 + Math.random() * 2;

test("System: Google key saved and never shown; Google road km used for the travel; a refused key stops", async ({ browser }) => {
  test.setTimeout(300_000);
  // A run that stopped half way leaves its invented key behind: start without one.
  await row(`DELETE FROM "system_settings" WHERE "key" = 'maps.apiKey'`);
  // The office login does not get System.
  const office = await signedInPage(browser, "one");
  expect((await office.goto("/settings/system"))?.status()).toBe(404);

  const page = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(page);
  await page.goto("/settings/system");
  // No key: only "+ Add"; the field opens on a tap.
  await expect(page.getByLabel("Server key (Places and Routes API)")).toHaveCount(0);
  await openKey(page, "server");
  const field = page.getByLabel("Server key (Places and Routes API)");
  await field.fill("short key");
  await page.getByRole("button", { name: "Save the key" }).click();
  await expect(page.locator(".form-answer").filter({ hasText: "That does not look like a Google API key." })).toBeVisible();
  const key = `fakeOk${tag}${"x".repeat(30)}`;
  await field.fill(key);
  await page.getByRole("button", { name: "Save the key" }).dblclick();
  const added = page.getByRole("button", { name: /^Server key ?Added/ });
  await expect(added).toBeVisible();
  await page.reload();
  await expect(added).toBeVisible();
  // Verified: one call each, and never the key in the answer.
  const verify = async () => {
    await page.getByRole("button", { name: "Verify Google keys" }).click();
    return page.getByRole("alertdialog", { name: "Verify Google keys" });
  };
  let popup = await verify();
  await expect(popup.locator("li.key-ok")).toHaveCount(2);
  await expect(popup.locator("li.key-bad")).toContainText("Not added yet.");
  await popup.getByRole("button", { name: "OK" }).click();
  expect(await page.content()).not.toContain(key);
  const stored = await row<{ value: string; secret: boolean }>(`SELECT "value", "secret" FROM "system_settings" WHERE "key" = 'maps.apiKey'`);
  expect(stored[0].secret).toBe(true);
  expect(stored[0].value).not.toContain(key);
  const audits = await row<{ line: string }>(`SELECT a::text AS "line" FROM "audit_logs" a WHERE a."entityId" = 'maps.apiKey'`);
  expect(audits.length).toBeGreaterThan(0);
  for (const a of audits) expect(a.line).not.toContain(key);

  // Two programmes on a free day, at two new map points.
  let off = 900 + Math.floor(Math.random() * 300);
  while ((await row(`SELECT 1 FROM "programmes" WHERE ("startsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date = $1::date`, [ist(off)])).length) off += 7;
  const day = ist(off);
  const place = async (name: string, la: number, lo: number) => (await row<{ id: string }>(`INSERT INTO "places" ("id", "name", "latitude", "longitude", "updatedAt") VALUES (uuidv7(), $1, $2, $3, now()) RETURNING "id"`, [name, la, lo]))[0].id;
  const prog = async (title: string, s: string, e: string, pl: string) =>
    (await row<{ id: string }>(`INSERT INTO "programmes" ("id", "title", "startsAt", "endsAt", "placeId", "updatedAt") VALUES (uuidv7(), $1, $2::timestamptz, $3::timestamptz, $4::uuid, now()) RETURNING "id"`, [title, s, e, pl]))[0].id;
  const a = { la: lat(), lo: 76.2 + Math.random() };
  const b = { la: a.la + 0.15, lo: a.lo + 0.02 };
  await prog(`E2E Route first ${tag}`, `${day}T09:00:00+05:30`, `${day}T10:00:00+05:30`, await place(`E2E Route A ${tag}`, a.la, a.lo));
  const second = await prog(`E2E Route second ${tag}`, `${day}T13:00:00+05:30`, `${day}T14:00:00+05:30`, await place(`E2E Route B ${tag}`, b.la, b.lo));
  const roads = async () => (await row<{ km: number; minutes: number }>(`SELECT "km", "minutes" FROM "road_routes" WHERE "a" IN ($1, $2)`, [`${a.la.toFixed(5)},${a.lo.toFixed(5)}`, `${b.la.toFixed(5)},${b.lo.toFixed(5)}`]));

  // The first look shows the straight-line estimate and asks Google afterwards; the next shows Google's.
  await page.goto(`/programmes/${second}?tab=travel`);
  await expect(page.locator(".inf.trip:visible .trip-card").first()).toBeVisible();
  await expect.poll(roads, { timeout: 20_000 }).toEqual([{ km: 54.3, minutes: 85 }]);
  await page.reload();
  await expect(page.locator(".inf.trip:visible .trip-card").first()).toContainText("54 km · about 1 hr 25 min");
  // Asked once: another look asks nothing more.
  const claims = async () => (await row(`SELECT 1 FROM "reminder_log" WHERE "key" LIKE 'maps:route:%'`)).length;
  const before = await claims();
  await page.reload();
  await expect(page.locator(".inf.trip:visible .trip-card").first()).toContainText("54 km");
  expect(await claims()).toBe(before);

  // The month's free amount used (filled in with test rows): nothing more is asked, System says so.
  const month = (await row<{ m: string }>(`SELECT to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS "m"`))[0].m;
  await row(`INSERT INTO "reminder_log" ("key") SELECT 'maps:route:' || $1 || '-00:e2e-' || $2 || '-' || g FROM generate_series(1, 9000) g`, [month, tag]);
  try {
    const full = await claims();
    const d = { la: lat(), lo: 75 + Math.random() };
    const fourth = await prog(`E2E Route fourth ${tag}`, `${day}T20:00:00+05:30`, `${day}T21:00:00+05:30`, await place(`E2E Route D ${tag}`, d.la, d.lo));
    await page.goto(`/programmes/${fourth}?tab=travel`);
    await expect(page.locator(".inf.trip:visible .trip-card").first()).toBeVisible();
    await page.waitForTimeout(2000);
    expect(await claims()).toBe(full);
    await page.goto("/settings/system");
    await expect(page.getByText("The free amount of this month is used").first()).toBeVisible();
  } finally {
    // Only the rows this test made.
    await row(`DELETE FROM "reminder_log" WHERE "key" LIKE $1`, [`maps:route:${month}-00:e2e-${tag}-%`]);
  }

  // Google switched off: nothing is asked for a new pair.
  await page.goto("/settings/system");
  await page.getByRole("button", { name: "Switch Google off" }).click();
  await expect(page.getByText("Google is off: nothing is sent to Google")).toBeVisible();
  const c = { la: lat(), lo: 75.5 + Math.random() };
  const third = await prog(`E2E Route third ${tag}`, `${day}T17:00:00+05:30`, `${day}T18:00:00+05:30`, await place(`E2E Route C ${tag}`, c.la, c.lo));
  await page.goto(`/programmes/${third}?tab=travel`);
  await expect(page.locator(".inf.trip:visible .trip-card").first()).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await claims()).toBe(before);
  await page.goto("/settings/system");
  await page.getByRole("button", { name: "Switch Google on" }).click();
  await expect(page.getByText("Google is on", { exact: true })).toBeVisible();

  // A refused key: one try, kept as "no road", and no more calls for a while.
  await openKey(page, "server");
  await page.getByLabel("Server key (Places and Routes API)").fill(`fake-refused-${tag}${"y".repeat(30)}`);
  await page.getByRole("button", { name: "Replace the key" }).click();
  await expect(page.getByLabel("Server key (Places and Routes API)")).toHaveCount(0);
  await page.goto(`/programmes/${third}?tab=travel`);
  await expect.poll(claims, { timeout: 20_000 }).toBe(before + 1);
  await page.reload();
  await page.waitForTimeout(1500);
  expect(await claims()).toBe(before + 1);
  const cKey = `${c.la.toFixed(5)},${c.lo.toFixed(5)}`;
  expect(await row(`SELECT 1 FROM "road_routes" WHERE "a" = $1 OR "b" = $1`, [cKey])).toHaveLength(0);

  // Clean up: the key is removed (emptied), so later tests run without one.
  await page.goto("/settings/system");
  popup = await verify();
  await expect(popup.locator("li.key-bad")).toHaveCount(3);
  await expect(popup).toContainText("Google refuses this key");
  await popup.getByRole("button", { name: "OK" }).click();
  await openKey(page, "server");
  await page.getByRole("button", { name: "Remove the key" }).click();
  await page.getByRole("alertdialog", { name: "Remove this?" }).getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("button", { name: "Add the server key" })).toBeVisible();
  clean();
});
