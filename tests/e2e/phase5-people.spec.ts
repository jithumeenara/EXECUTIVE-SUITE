import { expect, test } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// People and vehicles (Settings): add, edit, a double tap makes one row, the same name is refused,
// a phone never reaches the history, switching a driver off frees the vehicle. Names carry a tag.

const tag = Math.random().toString(36).slice(2, 8);

test("people and vehicles: add, edit, once, refuse, phone sealed, switch off", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const driver = `E2E Driver ${tag}`;
  const renamed = `E2E Driver B ${tag}`;
  const car = `E2E Car ${tag}`;
  const row = (sql: string, p: unknown[]) => query<Record<string, unknown>>(sql, p);

  // The list opens, with an empty state or rows.
  await page.goto("/settings/people");
  await expect(page.getByRole("heading", { level: 1, name: "People and vehicles" })).toBeVisible();

  // 1. Add a person with a phone; a double tap makes one row.
  await page.goto("/settings/people/new?kind=person");
  await page.getByLabel("Name", { exact: true }).fill(driver);
  await page.getByLabel("Drives a vehicle").check();
  await page.getByLabel("Phone").fill("+91 98470 12345");
  await page.getByRole("button", { name: "Add a person" }).dblclick();
  await page.waitForURL(/\/settings\/people$/, { timeout: 45_000 });
  await expect(page.getByRole("link", { name: new RegExp(driver) })).toBeVisible();
  const made = await row(`SELECT "id", "phoneSealed" FROM "people" WHERE lower("name") = lower($1)`, [driver]);
  expect(made).toHaveLength(1);
  expect(String(made[0].phoneSealed)).not.toContain("98470");
  const id = String(made[0].id);

  // The phone is not in any history row of this person.
  const hist = await row(`SELECT "summary", "before"::text AS b, "after"::text AS a FROM "audit_logs" WHERE "entityId" = $1`, [id]);
  expect(hist.length).toBeGreaterThan(0);
  expect(JSON.stringify(hist)).not.toMatch(/98470|9847012345/);

  // 2. The same name again, in other letters, is refused.
  await page.goto("/settings/people/new?kind=person");
  await page.getByLabel("Name", { exact: true }).fill(driver.toUpperCase());
  await page.getByRole("button", { name: "Add a person" }).click();
  await expect(page.locator(".form-answer[role=alert]")).toHaveText("A person with this name is already there.");
  expect(await row(`SELECT 1 FROM "people" WHERE lower("name") = lower($1)`, [driver])).toHaveLength(1);

  // 3. Edit: the phone is shown back; change the name; the history says only "phone changed".
  await page.goto(`/settings/people/${id}`);
  await expect(page.getByLabel("Phone")).toHaveValue("+91 98470 12345");
  await page.getByLabel("Name", { exact: true }).fill(renamed);
  await page.getByLabel("Phone").fill("+91 98470 55555");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".form-answer.is-ok")).toHaveText("Saved.");
  expect(await row(`SELECT 1 FROM "people" WHERE "id" = $1::uuid AND "name" = $2 AND "version" = 2`, [id, renamed])).toHaveLength(1);
  const hist2 = await row(`SELECT "summary", "before"::text AS b, "after"::text AS a FROM "audit_logs" WHERE "entityId" = $1`, [id]);
  expect(JSON.stringify(hist2)).toContain("phone changed");
  expect(JSON.stringify(hist2)).not.toMatch(/98470|55555/);

  // 4. A vehicle with this driver as the usual driver.
  await page.goto("/settings/people/new?kind=vehicle");
  await page.getByLabel("Name", { exact: true }).fill(car);
  await page.getByLabel("Number").fill("kl-02-ab-1234");
  await page.getByLabel("Usual driver").selectOption({ label: renamed });
  await page.getByRole("button", { name: "Add a vehicle" }).dblclick();
  // Decision 55: a new vehicle goes on to its own page, where its papers are added.
  await page.waitForURL(/\/settings\/people\/vehicle\/[0-9a-f-]+$/, { timeout: 45_000 });
  await page.goto("/settings/people");
  await expect(page.getByRole("link", { name: new RegExp(car) })).toContainText("KL-02-AB-1234");
  const v = await row(`SELECT "id", "number", "defaultDriverId" FROM "vehicles" WHERE lower("name") = lower($1)`, [car]);
  expect(v).toHaveLength(1);
  expect(v[0].number).toBe("KL-02-AB-1234");
  expect(v[0].defaultDriverId).toBe(id);

  // 5. Switching the driver off clears them as usual driver, and is written to the history.
  await page.goto(`/settings/people/${id}`);
  await page.getByRole("button", { name: "Switch off" }).click();
  await expect(page.getByRole("button", { name: "Switch on" })).toBeVisible({ timeout: 45_000 });
  expect(await row(`SELECT 1 FROM "people" WHERE "id" = $1::uuid AND NOT "active"`, [id])).toHaveLength(1);
  expect((await row(`SELECT "defaultDriverId" FROM "vehicles" WHERE "id" = $1::uuid`, [String(v[0].id)]))[0].defaultDriverId).toBeNull();
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'person.off'`, [id])).toHaveLength(1);
  await page.goto("/settings/people");
  await expect(page.getByRole("link", { name: new RegExp(renamed) })).toContainText("Switched off");

  // 6. The settings list points here; a visitor is sent to sign in.
  await page.goto("/settings");
  await expect(page.getByRole("link", { name: /People and vehicles/ })).toBeVisible();
  const visitor = await browser.newPage();
  await visitor.goto("/settings/people");
  await expect(visitor).toHaveURL(/\/login$/);

  clean();
});
