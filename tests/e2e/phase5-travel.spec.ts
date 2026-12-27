import { expect, test } from "@playwright/test";
import { drivesTo, noConsoleErrors, query, signedInPage } from "./helpers";

// Travel on the programme page (app-18, app-19): when to leave and how far, the one sheet for the
// driver, vehicle and people going along, the office's own minutes winning over the estimate, a
// clash and a busy driver said quietly, and Left → Arrived marked once each. Names carry a tag;
// the test data is made in the e2e database only.

const tag = Math.random().toString(36).slice(2, 8);
const off = 40 + Math.floor(Math.random() * 600);
const ist = (offsetDays: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offsetDays * 86_400_000));
const row = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => query<T>(sql, p);

async function place(name: string, lat: number, lng: number) {
  const r = await row<{ id: string }>(`INSERT INTO "places" ("id", "name", "latitude", "longitude", "updatedAt") VALUES (uuidv7(), $1, $2, $3, now()) RETURNING "id"`, [name, lat, lng]);
  return r[0].id;
}
async function programme(title: string, starts: string, ends: string, placeId: string | null) {
  const r = await row<{ id: string }>(`INSERT INTO "programmes" ("id", "title", "startsAt", "endsAt", "placeId", "updatedAt") VALUES (uuidv7(), $1, $2::timestamptz, $3::timestamptz, $4::uuid, now()) RETURNING "id"`, [
    title,
    starts,
    ends,
    placeId,
  ]);
  return r[0].id;
}
async function person(name: string, role: string) {
  const r = await row<{ id: string }>(`INSERT INTO "people" ("id", "name", "role", "updatedAt") VALUES (uuidv7(), $1, $2, now()) RETURNING "id"`, [name, role]);
  return r[0].id;
}

test("travel: leave time, the sheet, own minutes, clash, busy driver, left and arrived once", async ({ browser }) => {
  test.setTimeout(600_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  // A day with nothing else on it: earlier runs leave their programmes in the e2e database.
  let day = ist(off);
  for (let n = 1; (await row(`SELECT 1 FROM "programmes" WHERE ("startsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date = $1::date`, [day])).length; n++) day = ist(off + n * 7);
  const driver = `E2E Driver ${tag}`;
  const gunman = `E2E Gunman ${tag}`;
  const car = `E2E Office car ${tag}`;
  const driverId = await person(driver, "driver");
  await person(gunman, "gunman");
  const carRow = await row<{ id: string }>(`INSERT INTO "vehicles" ("id", "name", "defaultDriverId", "updatedAt") VALUES (uuidv7(), $1, $2::uuid, now()) RETURNING "id"`, [car, driverId]);
  const kollam = await place(`E2E Kollam ${tag}`, 8.8932, 76.6141);
  const sasthamcotta = await place(`E2E Sasthamcotta ${tag}`, 9.0408, 76.634);
  const first = `E2E Morning meeting ${tag}`;
  const second = `E2E Temple festival ${tag}`;
  await programme(first, `${day}T09:00:00+05:30`, `${day}T10:00:00+05:30`, kollam);
  const secondId = await programme(second, `${day}T12:00:00+05:30`, `${day}T13:00:00+05:30`, sasthamcotta);

  // 1. The trip from the programme before: when to leave, km and minutes, from where.
  await page.goto(`/programmes/${secondId}?tab=travel`);
  const travel = page.locator(".inf.trip");
  await expect(travel.locator("small").first()).toHaveText("Travel");
  await expect(travel.locator("b").first()).toContainText("Leave at");
  await expect(travel.locator(".trip-card")).toContainText(/\d+ km · about \d+ min/);
  await expect(travel.locator(".trip-card")).toContainText(`From ${first}`);
  // Marks only near the day itself.
  await expect(page.getByRole("button", { name: "Left", exact: true })).toHaveCount(0);

  // 2. The two small pictures on top (update 9): choosing the vehicle offers its usual driver; a double tap saves once.
  const chips = page.locator(".car-chips").filter({ visible: true });
  await page.getByRole("tab", { name: "Details" }).click();
  await expect(chips).toContainText("Nobody going along");
  await chips.getByRole("button", { name: /^Change the car/ }).click();
  const cars = page.getByRole("dialog", { name: "Car" });
  await cars.getByRole("radio", { name: car, exact: true }).check();
  await expect(cars.getByRole("radio", { name: driver })).toBeChecked();
  await cars.getByRole("button", { name: "Save" }).dblclick();
  await expect(cars).toBeHidden();
  await expect(chips).toContainText(`${driver} · ${car}`);
  await chips.getByRole("button", { name: /^Change who goes along/ }).click();
  const along = page.getByRole("dialog", { name: "Going along" });
  await along.getByRole("checkbox", { name: gunman }).check();
  await along.getByRole("button", { name: "OK" }).dblclick();
  await expect(along).toBeHidden();
  await expect(chips).toContainText(gunman);
  const trips = await row<{ id: string; version: number; driverId: string; vehicleId: string }>(`SELECT "id", "version", "driverId", "vehicleId" FROM "trips" WHERE "programmeId" = $1::uuid`, [secondId]);
  expect(trips).toHaveLength(1);
  expect(trips[0]).toMatchObject({ driverId, vehicleId: carRow[0].id });
  expect(await row(`SELECT 1 FROM "car_choices" WHERE "programmeId" = $1::uuid`, [secondId])).toHaveLength(1);
  expect(await row(`SELECT 1 FROM "trip_people" WHERE "tripId" = $1::uuid`, [trips[0].id])).toHaveLength(1);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" IN ('trip.car', 'trip.along')`, [secondId])).toHaveLength(2);

  // 3. The office's own minutes win: 150 minutes cannot be made in the 2 hours between them.
  await page.getByRole("tab", { name: "Travel" }).click();
  await page.getByRole("button", { name: "Change the distance or where they start" }).click();
  const sheet = page.getByRole("dialog", { name: "The way there" });
  await sheet.getByLabel("Minutes").fill("150");
  await sheet.getByRole("textbox", { name: "Km" }).fill("abc");
  await sheet.getByRole("button", { name: "OK" }).click();
  await expect(sheet.locator(".form-answer.is-error")).toHaveText("Km must be a whole number up to 5000.");
  await sheet.getByRole("textbox", { name: "Km" }).fill("23");
  await sheet.getByRole("button", { name: "OK" }).click();
  await expect(sheet).toBeHidden();
  await expect(travel.locator(".trip-card")).toContainText("23 km · 2 hr 30 min");
  await expect(travel.locator(".trip-warn.is-red")).toHaveText(`Cannot reach in time after ${first}.`);
  // The delay is passed on: it may start late.
  await expect(travel.locator(".trip-warn").filter({ hasText: "May start about 30 min late." })).toHaveCount(1);

  // Every save raises the version, so a sheet opened before another save is refused as stale.
  expect((await row<{ version: number }>(`SELECT "version" FROM "trips" WHERE "programmeId" = $1::uuid`, [secondId]))[0].version).toBeGreaterThan(trips[0].version);

  // 4. The same driver on another programme at the same time is said quietly.
  const third = `E2E Wedding ${tag}`;
  const thirdId = await programme(third, `${day}T12:15:00+05:30`, `${day}T13:00:00+05:30`, sasthamcotta);
  await drivesTo(thirdId, driverId);
  await page.reload();
  await expect(travel.locator(".trip-warn.is-red").filter({ hasText: "is also driving for" })).toContainText(third);

  // 5. Left, then Arrived, on a programme of today: once each, and a mistake can be taken back.
  const soon = new Date(Date.now() + 45 * 60_000);
  const todayTitle = `E2E Ward visit ${tag}`;
  const todayId = await programme(todayTitle, soon.toISOString(), new Date(soon.getTime() + 60 * 60_000).toISOString(), sasthamcotta);
  await page.goto(`/programmes/${todayId}?tab=travel`);
  await page.getByRole("button", { name: "Left", exact: true }).dblclick();
  await expect(travel.locator("b").first()).toContainText("Left at");
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'trip.left'`, [todayId])).toHaveLength(1);
  // Arrived a moment later is refused (a double tap is not a trip).
  await page.getByRole("button", { name: /^Arrived/ }).click();
  await expect(page.locator(".trip-mark .form-answer")).toContainText("Left less than 2 minutes ago");
  // Taken back by mistake, then marked again.
  await page.getByRole("button", { name: "Marked by mistake? Undo" }).click();
  await expect(page.getByRole("button", { name: "Left", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Left", exact: true }).click();
  // Saved first ("Arrived" stands there before leaving too), then the time is put back.
  await expect(travel.locator("b").first()).toContainText("Left at");
  await expect(page.getByRole("button", { name: /^Arrived/ })).toBeVisible();
  await row(`UPDATE "trips" SET "departedAt" = now() - interval '20 minutes' WHERE "programmeId" = $1::uuid`, [todayId]);
  await page.reload();
  await page.getByRole("button", { name: /^Arrived/ }).click();
  await expect(travel.locator("b").first()).toContainText(/Left at .+ · arrived at /);
  await expect(page.getByRole("button", { name: /^Arrived/ })).toHaveCount(0);
  const marks = await row<{ departedVia: string; arrivedVia: string; departedById: string | null }>(`SELECT "departedVia", "arrivedVia", "departedById" FROM "trips" WHERE "programmeId" = $1::uuid`, [todayId]);
  expect(marks[0]).toMatchObject({ departedVia: "app", arrivedVia: "app" });
  expect(marks[0].departedById).not.toBeNull();

  // 6. Postponing takes the people along to the new day; the car is that day's own (Next keeps the page left
  // behind, hidden, so only the visible card counts).
  await page.goto(`/programmes/${secondId}?tab=travel`);
  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByRole("button", { name: "Postponed" }).click();
  await page.getByLabel("New date").fill(ist(off + 2));
  await page.getByRole("button", { name: "Postpone", exact: true }).click();
  const anyway = page.getByRole("button", { name: "Save anyway" });
  await Promise.race([page.waitForURL((u) => !u.pathname.endsWith(secondId), { timeout: 45_000 }), anyway.waitFor({ timeout: 45_000 }).then(() => anyway.click())]).catch(() => undefined);
  await page.waitForURL((u) => /\/programmes\/[0-9a-f-]{36}$/.test(u.pathname) && !u.pathname.endsWith(secondId), { timeout: 45_000 });
  await expect(chips).toContainText(gunman);
  await expect(chips).not.toContainText(car);

  clean();
});
