import { expect, test } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// The long-trip page: a flight or train leg added, changed and removed; the ticket and the
// pickup phone kept sealed and never written to the audit log; a double tap saves once; an old
// page is refused. The test data is made in the e2e database only.

const tag = Math.random().toString(36).slice(2, 8);
const off = 40 + Math.floor(Math.random() * 600);
const ist = (offsetDays: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offsetDays * 86_400_000));
const row = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => query<T>(sql, p);

test("long trip: add, change and remove a leg; ticket sealed; one save per double tap; old page refused", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  // A day with nothing on it yet (earlier runs leave their programmes in the e2e database).
  let day = ist(off);
  for (let n = 1; (await row(`SELECT 1 FROM "programmes" WHERE ("startsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date = $1::date`, [day])).length; n++) day = ist(off + n * 7);
  const title = `E2E Delhi meeting ${tag}`;
  const ticket = `PNR${tag.toUpperCase()}`;
  const phone = "9876501234";
  const r = await row<{ id: string }>(`INSERT INTO "programmes" ("id", "title", "startsAt", "endsAt", "updatedAt") VALUES (uuidv7(), $1, $2::timestamptz, $3::timestamptz, now()) RETURNING "id"`, [
    title,
    `${day}T15:00:00+05:30`,
    `${day}T16:00:00+05:30`,
  ]);
  const id = r[0].id;

  // 1. From the programme page to the trip page; nothing there yet.
  await page.goto(`/programmes/${id}?tab=travel`);
  await page.getByRole("link", { name: "Add a flight or train" }).click();
  await expect(page).toHaveURL(new RegExp(`/programmes/${id}/trip$`));
  await expect(page.getByText("No flight or train yet.")).toBeVisible();

  // 2. A wrong time is refused in words; then a flight is saved once with a double tap.
  await page.getByRole("button", { name: "+ Add a leg" }).click();
  const sheet = page.getByRole("dialog", { name: "Add a leg" });
  await sheet.getByLabel("From", { exact: true }).fill("Thiruvananthapuram");
  await sheet.getByLabel("To", { exact: true }).fill("Delhi");
  await sheet.getByLabel("Leaves", { exact: true }).fill(`${day}T12:00`);
  await sheet.getByLabel("Arrives", { exact: true }).fill(`${day}T11:00`);
  await sheet.getByLabel("Flight or train number").fill("6E 2131");
  await sheet.getByLabel("PNR / ticket number").fill(ticket);
  await sheet.getByRole("radio", { name: "Someone else" }).check();
  await sheet.getByLabel("Name", { exact: true }).fill(`E2E Pickup ${tag}`);
  await sheet.getByLabel("Phone", { exact: true }).fill(phone);
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("alert")).toHaveText("It must arrive after it leaves.");
  await sheet.getByLabel("Arrives", { exact: true }).fill(`${day}T14:50`);
  await sheet.getByRole("button", { name: "Save" }).dblclick();
  await expect(sheet).toBeHidden();

  const card = page.locator(".leg-card:visible");
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Flight 6E 2131");
  await expect(card).toContainText(ticket);
  await expect(card.getByRole("link", { name: `Call E2E Pickup ${tag}` })).toHaveAttribute("href", `tel:${phone}`);

  const legs = await row<{ ticketSealed: string; pickupPhoneSealed: string; position: number }>(
    `SELECT l."ticketSealed", l."pickupPhoneSealed", l."position" FROM "trip_legs" l JOIN "trips" t ON t."id" = l."tripId" WHERE t."programmeId" = $1::uuid`,
    [id],
  );
  expect(legs).toHaveLength(1);
  expect(legs[0].ticketSealed).not.toContain(ticket);
  expect(legs[0].pickupPhoneSealed).not.toContain(phone);
  const audits = await row<{ line: string }>(`SELECT a::text AS "line" FROM "audit_logs" a WHERE a."entityId" = $1`, [id]);
  expect(audits.filter((a) => a.line.includes("trip.leg.add"))).toHaveLength(1);
  for (const a of audits) {
    expect(a.line).not.toContain(ticket);
    expect(a.line).not.toContain(phone);
  }

  // 2b. A second leg starts from an empty form (it once kept the first one's numbers), and
  // removing it leaves the first.
  await page.getByRole("button", { name: "+ Add a leg" }).click();
  const second = page.getByRole("dialog", { name: "Add a leg" });
  await expect(second.getByLabel("Flight or train number")).toHaveValue("");
  await expect(second.getByLabel("PNR / ticket number")).toHaveValue("");
  await second.getByRole("radio", { name: "Car" }).check();
  await second.getByLabel("From", { exact: true }).fill("Delhi airport");
  await second.getByLabel("To", { exact: true }).fill("Kerala House");
  await second.getByLabel("Leaves", { exact: true }).fill(`${day}T14:55`);
  await second.getByLabel("Arrives", { exact: true }).fill(`${day}T15:40`);
  await second.getByRole("button", { name: "Save" }).click();
  await expect(second).toBeHidden();
  const car = page.locator(".leg-card:visible").filter({ hasText: "Delhi airport" });
  // The card's own lines (its closed sheet holds hints such as "6E 2131"): no number, ticket or pickup.
  await expect(car.locator(".leg-top b")).toHaveText("Car");
  await expect(car.locator(".leg-more")).toHaveCount(0);
  await expect(car.locator(".leg-times")).toContainText("Delhi airport");
  await car.getByRole("button", { name: "Change this leg" }).click();
  const carSheet = page.getByRole("dialog", { name: "Change this leg" });
  await carSheet.getByRole("button", { name: "Remove this leg" }).click();
  await carSheet.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.locator(".leg-card:visible")).toHaveCount(1);
  expect((await row<{ kind: string }>(`SELECT "kind" FROM "trips" WHERE "programmeId" = $1::uuid`, [id]))[0].kind).toBe("long");

  // 3. The programme page shows the leg, says it lands too close to the start, links back here.
  await page.goto(`/programmes/${id}?tab=travel`);
  const travel = page.locator(".inf.trip:visible");
  await expect(travel.locator(".trip-legs")).toContainText("Flight 6E 2131");
  await expect(travel.locator(".trip-warn.is-red")).toContainText("Arrives at");
  await expect(travel).not.toContainText(ticket);
  await travel.getByRole("link", { name: "Flight, train and tickets" }).click();
  await expect(page).toHaveURL(new RegExp(`/programmes/${id}/trip$`));

  // 4. Change it: an earlier landing, and the warning goes.
  await page.locator(".leg-card:visible").getByRole("button", { name: "Change this leg" }).click();
  const edit = page.getByRole("dialog", { name: "Change this leg" });
  await edit.getByLabel("Arrives", { exact: true }).fill(`${day}T14:00`);
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'trip.leg.change'`, [id])).toHaveLength(1);
  await page.goto(`/programmes/${id}?tab=travel`);
  await expect(page.locator(".inf.trip:visible .trip-warn.is-red")).toHaveCount(0);

  // 5. Somebody else changes the trip meanwhile: this page's save is refused.
  await page.goto(`/programmes/${id}/trip`);
  await row(`UPDATE "trips" SET "version" = "version" + 1 WHERE "programmeId" = $1::uuid`, [id]);
  await page.locator(".leg-card:visible").getByRole("button", { name: "Change this leg" }).click();
  const late = page.getByRole("dialog", { name: "Change this leg" });
  await late.getByLabel("To", { exact: true }).fill("New Delhi");
  await late.getByRole("button", { name: "Save" }).click();
  await expect(late.getByRole("alert")).toHaveText("Somebody changed this meanwhile. Look again and retry.");
  expect(await row(`SELECT 1 FROM "trip_legs" l JOIN "trips" t ON t."id" = l."tripId" WHERE t."programmeId" = $1::uuid AND l."toText" = 'New Delhi'`, [id])).toHaveLength(0);

  // 6. Remove it (asked once more); the trip goes back to road.
  await page.reload();
  await page.locator(".leg-card:visible").getByRole("button", { name: "Change this leg" }).click();
  const rm = page.getByRole("dialog", { name: "Change this leg" });
  await rm.getByRole("button", { name: "Remove this leg" }).click();
  await expect(rm).toContainText("Remove Thiruvananthapuram → Delhi?");
  await rm.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("No flight or train yet.")).toBeVisible();
  expect(await row(`SELECT 1 FROM "trip_legs" l JOIN "trips" t ON t."id" = l."tripId" WHERE t."programmeId" = $1::uuid`, [id])).toHaveLength(0);
  expect((await row<{ kind: string }>(`SELECT "kind" FROM "trips" WHERE "programmeId" = $1::uuid`, [id]))[0].kind).toBe("road");

  clean();
});
