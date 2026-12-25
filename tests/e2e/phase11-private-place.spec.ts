import { expect, test } from "@playwright/test";
import { login, query, signedInPage } from "./helpers";

// Security review 25 Dec 2026, M1: a place known only from a private programme never lends its name
// to another programme at the same spot, by a pin, or by the same name.

const tag = Math.random().toString(36).slice(2, 8);
const name = (x: string) => `E2E Priv ${tag} ${x}`;
const LAT = 8.4 + Math.random() * 0.2;
const LNG = 74.1 + Math.random() * 0.2;

test.afterAll(async () => {
  await query(`DELETE FROM "programmes" WHERE "title" LIKE $1`, [`E2E Priv ${tag}%`]);
});

test("a private programme's place is not taken for another programme; a typed name is kept", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await signedInPage(browser, "one");
  const [{ id }] = await query<{ id: string }>(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt","updatedById") VALUES (gen_random_uuid(), $1, $2, $3, now(), (SELECT "id" FROM "user" WHERE "username" = $4)) RETURNING "id"`, [name("clinic"), LAT, LNG, login("one").username]);
  await query(`INSERT INTO "programmes" ("id","title","kind","status","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, 'private', 'planned', '2071-02-02 05:00', '2071-02-02 06:00', $2::uuid, now())`, [name("secret"), id]);
  const add = async (title: string, day: string, place: string) => {
    await page.goto("/programmes/new");
    await page.locator("#title").fill(name(title));
    await page.locator("#date").fill(day);
    await page.locator("#start").fill("10:00");
    await page.locator("#end").fill("11:00");
    await page.locator("#place").fill(place);
    await page.locator("form.form button.btn-pri").click();
    const rows = () => query<{ id: string; name: string; latitude: number | null }>(`SELECT p."id", p."name", p."latitude" FROM "programmes" g JOIN "places" p ON p."id" = g."placeId" WHERE g."title" = $1`, [name(title)]);
    await expect.poll(async () => (await rows()).length).toBe(1);
    return (await rows())[0];
  };
  const pin = await add("by pin", "2071-03-03", `${(LAT + 0.0002).toFixed(6)}, ${LNG.toFixed(6)}`);
  expect(pin.id).not.toBe(id);
  expect(pin.name).not.toContain("clinic");
  const named = await add("by name", "2071-03-04", name("clinic"));
  expect(named.id).not.toBe(id);
  expect(named.latitude).toBeNull();
  // Close to a place that is no secret, but with another name typed: the typed name counts.
  const hall = await add("typed", "2071-03-05", `${name("hall")} @ ${(LAT + 0.0003).toFixed(6)}, ${LNG.toFixed(6)}`);
  expect(hall.name).toBe(name("hall"));
  // The same name at the same spot is the same place.
  expect((await add("again", "2071-03-06", `${name("HALL")} @ ${(LAT + 0.0003).toFixed(6)}, ${LNG.toFixed(6)}`)).id).toBe(hall.id);
});
