import { expect, test } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// Flights and trains (update 7): one added from "how do they go?", its own page with new times, got on,
// landed, called off and the vehicle there; the ticket and every phone sealed and never in the history; a
// double tap saves once; an old page is refused; the day shows it with when to leave. Made in the e2e
// database only.

const tag = Math.random().toString(36).slice(2, 8);
const off = 40 + Math.floor(Math.random() * 600);
const ist = (offsetDays: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offsetDays * 86_400_000));
const row = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => query<T>(sql, p);

// Left there, it would say "Delhi" in a month that phase9-where looks at.
const clean = async () => {
  await row(`DELETE FROM "trip_legs" WHERE "tripId" IN (SELECT t."id" FROM "trips" t JOIN "programmes" p ON p."id" = t."programmeId" WHERE p."title" LIKE 'E2E Delhi meeting %')`);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E Delhi meeting %'`);
};
test.beforeAll(clean);
test.afterAll(clean);

test("a flight: added once, on the day, new time, vehicle there, marks, called off, removed", async ({ browser }) => {
  test.setTimeout(420_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  // A day with nothing on it yet (earlier runs leave their programmes in the e2e database).
  let day = ist(off);
  for (let n = 1; (await row(`SELECT 1 FROM "programmes" WHERE ("startsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date = $1::date`, [day])).length; n++) day = ist(off + n * 7);
  const title = `E2E Delhi meeting ${tag}`;
  const ticket = `PNR${tag.toUpperCase()}`;
  const phone = "9876501234";
  const id = (await row<{ id: string }>(`INSERT INTO "programmes" ("id", "title", "startsAt", "endsAt", "updatedAt") VALUES (uuidv7(), $1, $2::timestamptz, $3::timestamptz, now()) RETURNING "id"`, [title, `${day}T15:00:00+05:30`, `${day}T16:00:00+05:30`]))[0].id;
  const legs = () => row<{ id: string; ticketSealed: string | null; pickupPhoneSealed: string | null; rideArrangerPhoneSealed: string | null; tripId: string | null; cancelledForId: string | null; plannedArrivesAt: Date | null; landedAt: Date | null }>(`SELECT l.* FROM "trip_legs" l LEFT JOIN "trips" t ON t."id" = l."tripId" WHERE t."programmeId" = $1::uuid OR l."cancelledForId" = $1::uuid`, [id]);

  // 1. "How do they go?" on the travel tab: flight opens the form at once.
  await page.goto(`/programmes/${id}?tab=travel`);
  await page.getByRole("group", { name: "How do they go?" }).getByRole("link", { name: "Flight" }).click();
  await expect(page).toHaveURL(new RegExp(`/programmes/${id}/trip\\?add=flight$`));
  const sheet = page.getByRole("dialog", { name: "Add the way there" });
  await expect(sheet.getByRole("radio", { name: "Flight" })).toBeChecked();

  // 2. A wrong time is refused in words; then it is saved once with a double tap.
  await sheet.getByLabel("From", { exact: true }).fill("Kochi");
  await sheet.getByLabel("To", { exact: true }).fill("Delhi");
  await sheet.getByLabel("Leaves at", { exact: true }).fill("11:00");
  await sheet.getByLabel("Arrives at", { exact: true }).fill("10:00");
  await sheet.getByLabel("Flight or train number").fill("6E 2131");
  await sheet.getByLabel("PNR / ticket number").fill(ticket);
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("alert")).toHaveText("It must arrive after it leaves.");
  await sheet.getByLabel("Arrives at", { exact: true }).fill("14:30");
  await sheet.getByRole("button", { name: "Save" }).dblclick();
  await expect(sheet).toBeHidden();
  const card = page.locator(".leg-card:visible");
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Flight 6E 2131");
  await expect(card).toContainText(/Vehicle in .+: Not arranged/);
  expect(await legs()).toHaveLength(1);
  expect((await legs())[0].ticketSealed).not.toContain(ticket);

  // 3. The programme says they will be there too late: half an hour out of the airport counts.
  await page.goto(`/programmes/${id}?tab=travel`);
  const travel = page.locator(".inf.trip:visible");
  await expect(travel.locator(".trip-legs")).toContainText("Flight 6E 2131");
  await expect(travel.locator(".trip-warn.is-red")).toContainText("Arrives at");
  await expect(travel).not.toContainText(ticket);

  // 4. Its own page: an earlier time given once keeps the one on the ticket, and the warning goes.
  await travel.locator(".trip-legs a").click();
  await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]{36}$/);
  const legId = page.url().split("/").at(-1)!;
  await expect(page.locator(".leg-ticket:visible")).toHaveText(ticket);
  await page.getByRole("button", { name: "New time" }).click();
  const late = page.getByRole("dialog", { name: "New time" });
  await late.getByLabel("Leaves at", { exact: true }).fill("09:30");
  await late.getByLabel("Arrives at", { exact: true }).fill("12:30");
  await late.getByRole("button", { name: "Save" }).click();
  await expect(late).toBeHidden();
  await expect(page.locator(".tk-was:visible").first()).toContainText("On the ticket:");
  expect((await legs())[0].plannedArrivesAt).not.toBeNull();

  // 5. The vehicle there: asked of the organisers, then its driver; both phones sealed, call buttons here.
  await page.getByRole("button", { name: "Add who fetches them" }).click();
  let ride = page.getByRole("dialog", { name: /^Vehicle in / });
  await ride.getByRole("button", { name: "Save" }).click();
  await expect(ride.getByRole("alert")).toBeVisible();
  await ride.getByRole("radio", { name: "Organisers" }).check();
  await ride.locator('[name="arranger"]').fill(`E2E Asked ${tag}`);
  await ride.locator('[name="arrangerPhone"]').fill("9876509999");
  await ride.getByRole("button", { name: "Save" }).click();
  await expect(ride).toBeHidden();
  await expect(page.locator("#ride:visible .leg-tag")).toHaveText("Asked for");
  await page.getByRole("button", { name: "Change who fetches them" }).click();
  ride = page.getByRole("dialog", { name: /^Vehicle in / });
  await ride.locator('[name="driver"]').fill(`E2E Pickup ${tag}`);
  await ride.locator('[name="driverPhone"]').fill(phone);
  await ride.getByLabel("Vehicle and number").fill("Innova DL 1C 0001");
  await ride.getByLabel("Where it waits").fill("Exit 2");
  await ride.getByRole("button", { name: "Save" }).click();
  await expect(ride).toBeHidden();
  await expect(page.locator("#ride:visible .leg-tag")).toHaveText("Arranged");
  await expect(page.getByRole("link", { name: `Call E2E Pickup ${tag}` })).toHaveAttribute("href", `tel:${phone}`);
  const kept = (await legs())[0];
  expect(kept.pickupPhoneSealed).not.toContain(phone);
  expect(kept.rideArrangerPhoneSealed).not.toContain("9876509999");

  // 6. The day: when to leave for the airport, the flight, the vehicle there.
  await page.goto(`/calendar/${day}`);
  await expect(page.locator(".tl-leg:visible")).toContainText("Flight 6E 2131");
  await expect(page.locator(".tl-way:visible").filter({ hasText: "to the airport" })).toBeVisible();
  await expect(page.locator(".tl-way.is-ride:visible")).toContainText(`Driver: E2E Pickup ${tag}`);
  await expect(page.locator(".page-body:visible")).not.toContainText(phone);

  // 7. An old page is refused.
  await page.goto(`/tickets/${legId}`);
  await row(`UPDATE "trip_legs" SET "version" = "version" + 1 WHERE "id" = $1::uuid`, [legId]);
  await page.getByRole("button", { name: "Change", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Change", exact: true });
  await edit.getByLabel("To", { exact: true }).fill("New Delhi");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit.getByRole("alert")).toHaveText("Somebody changed this meanwhile. Look again and retry.");

  // 8. Got on and landed: only near the time; the marks can be taken back.
  await page.reload();
  await expect(page.getByRole("button", { name: "Tap once they got on" })).toHaveCount(0);
  await row(`UPDATE "trip_legs" SET "departsAt" = now() - interval '3 hours', "arrivesAt" = now() + interval '10 minutes', "plannedDepartsAt" = NULL, "plannedArrivesAt" = NULL WHERE "id" = $1::uuid`, [legId]);
  await page.reload();
  await page.getByRole("button", { name: "Tap once it has landed" }).dblclick();
  await expect(page.locator(".tk-card:visible .leg-tag").first()).toHaveText("Arrived");
  expect((await legs())[0].landedAt).not.toBeNull();
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'ticket.landed'`, [id])).toHaveLength(1);
  await page.getByRole("button", { name: "Marked by mistake? Undo" }).click();
  await expect(page.getByRole("button", { name: "Tap once it has landed" })).toBeVisible();

  // 9. Called off: it stays to be seen but no way counts it; then it is on again on the same programme.
  await page.getByRole("button", { name: "Called off" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("button", { name: "It is on again" })).toBeVisible();
  expect((await legs())[0]).toMatchObject({ tripId: null, cancelledForId: id });
  await page.getByRole("button", { name: "It is on again" }).click();
  await expect(page.getByRole("button", { name: "Tap once it has landed" })).toBeVisible();
  expect((await legs())[0].tripId).not.toBeNull();

  // 10. Deleted, asked once more; the trip goes by road again. Nothing secret is in the history.
  await page.getByRole("button", { name: "Delete this journey" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "OK" }).click();
  await expect(page).toHaveURL(new RegExp(`/programmes/${id}/trip$`));
  await expect(page.getByText("Nothing added yet.").first()).toBeVisible();
  expect(await legs()).toHaveLength(0);
  expect((await row<{ kind: string }>(`SELECT "kind" FROM "trips" WHERE "programmeId" = $1::uuid`, [id]))[0].kind).toBe("road");
  const audits = await row<{ line: string }>(`SELECT a::text AS "line" FROM "audit_logs" a WHERE a."entityId" = $1`, [id]);
  expect(audits.filter((a) => a.line.includes("trip.leg.add"))).toHaveLength(1);
  for (const a of audits) for (const secret of [ticket, phone, "9876509999", `E2E Asked ${tag}`]) expect(a.line).not.toContain(secret);
  clean();
});

test("a postponed programme gives its flight to the next one, and a day without any keeps it", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await signedInPage(browser, "one");
  // What an earlier run of this test left on those days would be "the next one".
  await row(`DELETE FROM "programmes" WHERE ("title" LIKE 'E2E First %' OR "title" LIKE 'E2E Second %') AND "startsAt" > now() + interval '4 years'`);
  const day = ist(off + 1500);
  const next = ist(off + 1501);
  const add = async (title: string, on: string) => (await row<{ id: string }>(`INSERT INTO "programmes" ("id", "title", "startsAt", "endsAt", "updatedAt") VALUES (uuidv7(), $1, $2::timestamptz, $3::timestamptz, now()) RETURNING "id"`, [title, `${on}T15:00:00+05:30`, `${on}T16:00:00+05:30`]))[0].id;
  const [a, b] = [await add(`E2E First ${tag}`, day), await add(`E2E Second ${tag}`, next)];
  const trip = (await row<{ id: string }>(`INSERT INTO "trips" ("id", "programmeId", "kind", "updatedAt") VALUES (uuidv7(), $1::uuid, 'long', now()) RETURNING "id"`, [a]))[0].id;
  const leg = (await row<{ id: string }>(`INSERT INTO "trip_legs" ("id", "tripId", "position", "mode", "fromText", "toText", "departsAt", "arrivesAt", "updatedAt") VALUES (uuidv7(), $1::uuid, 1, 'train', 'Ernakulam', $2, $3::timestamptz, $4::timestamptz, now()) RETURNING "id"`, [trip, `Kozhikode ${tag}`, `${day}T06:00:00+05:30`, `${day}T10:00:00+05:30`]))[0].id;
  const at = async () => (await row<{ programmeId: string | null }>(`SELECT t."programmeId" FROM "trip_legs" l LEFT JOIN "trips" t ON t."id" = l."tripId" WHERE l."id" = $1::uuid`, [leg]))[0]?.programmeId ?? null;
  for (const [from, to] of [
    [a, b],
    [b, null],
  ] as const) {
    await page.goto(`/programmes/${from}`);
    await page.getByRole("button", { name: "Postponed" }).click();
    await page.getByLabel("New date").fill(ist(off + 1504));
    await page.getByRole("button", { name: "Postpone", exact: true }).click();
    // The ticket is for the old day: said first.
    await page.getByRole("button", { name: "Save anyway" }).click();
    await expect.poll(at).toBe(to);
  }
  // It is still on its day, and says so itself.
  await page.goto(`/calendar/${day}`);
  await page.locator(".tl-leg:visible").filter({ hasText: `Kozhikode ${tag}` }).click();
  await expect(page.getByText("Not tied to a programme.")).toBeVisible();
  await row(`DELETE FROM "trip_legs" WHERE "id" = $1::uuid`, [leg]);
});
