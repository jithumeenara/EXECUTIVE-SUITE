import { expect, test, type Page } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage } from "./helpers";

// The owner's wishes of 30 Dec 2026 (docs/rebuild/UPDATE11.md): the Global Admin ticks who may add people and
// who may add logins, and chooses who is in charge of an office; "attended" shows as soon as they are there.

const tag = Math.random().toString(36).slice(2, 8);
const name = (x: string) => `E2E T37 ${x} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const id = async (sql: string, p: unknown[] = []) => String((await row(sql, p))[0].id);
const NOW = `(now() AT TIME ZONE 'UTC')`;
const two = login("two").username;
const may = (people: boolean, logins: boolean) => row(`UPDATE "user" SET "addsPeople" = $2, "addsLogins" = $3 WHERE "username" = $1`, [two, people, logins]);
const count = async (x: string) => (await row(`SELECT 1 FROM "people" WHERE "name" = $1`, [name(x)])).length;
/** Fields put into the form by hand, as somebody could who does not have them. */
const forge = (page: Page, fields: Record<string, string>, of = 'input[name="name"]') =>
  page.evaluate(
    ([all, sel]) => {
      const form = [...document.querySelectorAll(sel)].find((x) => (x as HTMLElement).offsetParent)!.closest("form")!;
      for (const [k, v] of Object.entries(all)) {
        form.querySelectorAll(`[name="${k}"]`).forEach((x) => x.removeAttribute("name"));
        form.append(Object.assign(document.createElement("input"), { type: "hidden", name: k, value: v }));
      }
    },
    [fields, of] as [Record<string, string>, string],
  );

test.use({ actionTimeout: 20_000 });
test.afterAll(async () => {
  await may(true, false);
  await row(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T37 %'`);
  await row(`DELETE FROM "member_bases" WHERE "label" LIKE 'E2E T37 %'`);
  await row(`UPDATE "user" SET "active" = false, "alertLabel" = 'none' WHERE "username" LIKE 'e2e\\_t37%'`);
  await row(`UPDATE "people" SET "active" = false WHERE "name" LIKE 'E2E T37 %'`);
});

test("who may add people and logins is ticked by the Global Admin, and the server keeps to it", async ({ browser }) => {
  test.setTimeout(300_000);
  await may(false, false);
  const office = await signedInPage(browser, "two");
  const clean = noConsoleErrors(office);
  const add = office.getByRole("link", { name: "Add a person" }).filter({ visible: true });
  await office.goto("/settings/people");
  await expect(office.getByRole("link", { name: "Add a vehicle" }).filter({ visible: true })).toBeVisible();
  await expect(add).toHaveCount(0);
  // By its address: the vehicle's form, and none for a person.
  await office.goto("/settings/people/new?kind=vehicle");
  await expect(office.locator("#number:visible")).toBeVisible();
  await office.goto("/settings/people/new?kind=person");
  await expect(office.getByText("Page not found. It may have been removed.")).toBeVisible();
  await expect(office.locator("#name")).toHaveCount(0);

  // Ticked on their login by the Global Admin.
  const ga = await signedInPage(browser, "ga");
  await ga.goto(`/settings/logins/${await id(`SELECT "id" FROM "user" WHERE "username" = $1`, [two])}`);
  await ga.locator("summary", { hasText: "This login may" }).click();
  await ga.getByLabel("Add new people").check();
  await ga.locator("form:visible").filter({ has: ga.getByLabel("Add new people") }).getByRole("button", { name: "Save", exact: true }).dblclick();
  await expect.poll(async () => (await row(`SELECT "addsPeople" AS p, "addsLogins" AS l FROM "user" WHERE "username" = $1`, [two]))[0]).toEqual({ p: true, l: false });

  // People, but no login: not offered, and refused when it is sent all the same.
  await office.goto("/settings/people");
  await add.click();
  await office.getByLabel("Name", { exact: true }).fill(name("Anu"));
  await expect(office.getByLabel("Needs a login")).toHaveCount(0);
  await forge(office, { login: "1", username: `e2e_t37a${tag}@example.com`, password: `pw-${tag}-Zq7!xx`, label: "pa" });
  await office.getByRole("button", { name: "Add a person" }).click();
  await expect(office.locator(".form-answer[role=alert]:visible")).toHaveText("You may not do this.");
  expect(await count("Anu")).toBe(0);

  // The right is taken away while the form is open.
  await office.goto("/settings/people/new?kind=person");
  await office.getByLabel("Name", { exact: true }).fill(name("Anu"));
  await may(false, false);
  await office.getByRole("button", { name: "Add a person" }).click();
  await expect(office.locator(".form-answer[role=alert]:visible")).toHaveText("You may not do this.");
  expect(await count("Anu")).toBe(0);

  // Logins as well: a driver's gets no office alerts first, and the new login may add nothing itself, whatever is sent.
  await may(true, true);
  await office.goto("/settings/people/new?kind=person");
  await office.getByLabel("Name", { exact: true }).fill(name("Anu"));
  await office.getByLabel("Needs a login").check();
  await expect(office.getByLabel("Alerts as")).toHaveValue("pa");
  await office.getByLabel("Drives a vehicle").check();
  await expect(office.getByLabel("Alerts as")).toHaveValue("none");
  await expect(office.getByText("This login may")).toHaveCount(0);
  await office.getByLabel("Mail ID", { exact: true }).fill(`e2e_t37b${tag}@example.com`);
  await office.getByLabel("Password", { exact: true }).fill(`pw-${tag}-Zq7!xx`);
  await forge(office, { addsPeople: "1", addsLogins: "1" });
  await office.getByRole("button", { name: "Add a person" }).dblclick();
  await office.waitForURL(/\/settings\/people$/);
  expect(await row(`SELECT "alertLabel" AS a, "addsPeople" AS p, "addsLogins" AS l, "role" AS r FROM "user" WHERE "username" = $1`, [`e2e_t37b${tag}@example.com`])).toEqual([{ a: "none", p: false, l: false, r: "office" }]);

  // Somebody on the list too; never as the member, and no password or switch of a login that is there.
  const biju = await id(`INSERT INTO "people" ("id","name","role","updatedAt") VALUES (uuidv7(), $1, 'staff', now()) RETURNING "id"`, [name("Biju")]);
  await office.goto(`/settings/people/${biju}`);
  await office.locator("summary", { hasText: "Add a login" }).click();
  await office.getByLabel("Mail ID", { exact: true }).fill(`e2e_t37c${tag}@example.com`);
  await office.getByLabel("Password", { exact: true }).fill(`pw-${tag}-Zq7!xx`);
  await forge(office, { label: "executive" }, 'input[name="username"]');
  await office.getByRole("button", { name: "Add login" }).click();
  await expect(office.locator(".form-answer[role=alert]:visible")).toBeVisible();
  expect(await row(`SELECT 1 FROM "user" WHERE "username" = $1`, [`e2e_t37c${tag}@example.com`])).toHaveLength(0);
  await office.reload();
  await office.locator("summary", { hasText: "Add a login" }).click();
  await office.getByLabel("Mail ID", { exact: true }).fill(`e2e_t37c${tag}@example.com`);
  await office.getByLabel("Password", { exact: true }).fill(`pw-${tag}-Zq7!xx`);
  await office.getByRole("button", { name: "Add login" }).dblclick();
  await expect(office.getByText("the name cannot be changed here")).toBeVisible();
  for (const b of ["Set new password", "Switch off", "Delete"]) await expect(office.getByRole("button", { name: b })).toHaveCount(0);
  // Nothing that reaches their browser tells who gave the right.
  expect(await office.content()).not.toMatch(/Global Admin|superadmin|addsLogins/);
  clean();
});

test("who is in charge of an office is the Global Admin's choice, whatever an office login sends", async ({ browser }) => {
  test.setTimeout(240_000);
  await may(true, false);
  const place = await id(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (uuidv7(), $1, 8.9, 76.6, now()) RETURNING "id"`, [name("place")]);
  const base = await id(`INSERT INTO "member_bases" ("id","kind","label","placeId") VALUES (uuidv7(), 'office', $1, $2::uuid) RETURNING "id"`, [name("office"), place]);
  const cini = await id(`INSERT INTO "people" ("id","name","role","updatedAt") VALUES (uuidv7(), $1, 'staff', now()) RETURNING "id"`, [name("Cini")]);
  const chief = async () => (await row(`SELECT "inChargeId" AS c FROM "member_bases" WHERE "id" = $1::uuid`, [base]))[0].c;
  const page = await signedInPage(browser, "two");
  await page.goto(`/settings/people/${cini}`);
  await page.locator("#base:visible").selectOption(base);
  await expect(page.getByLabel(/^In charge here/)).toHaveCount(0);
  await forge(page, { inChargeAsked: "1", inCharge: base });
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await expect(page.getByText("Saved.").first()).toBeVisible();
  expect(await row(`SELECT "baseId" AS b FROM "people" WHERE "id" = $1::uuid`, [cini])).toEqual([{ b: base }]);
  expect(await chief()).toBeNull();

  await page.goto(`/settings/bases/${base}`);
  await expect(page.locator("#label:visible")).toBeVisible();
  await expect(page.getByLabel("In charge here")).toHaveCount(0);
  await forge(page, { inCharge: cini }, 'input[name="label"]');
  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForURL(/\/settings\/bases$/);
  expect(await chief()).toBeNull();

  const ga = await signedInPage(browser, "ga");
  await ga.goto(`/settings/people/${cini}`);
  await ga.getByLabel(/^In charge here/).check();
  await ga.getByRole("button", { name: "Save", exact: true }).first().dblclick();
  await expect.poll(chief).toBe(cini);
  // An office login's own change of that page leaves it as it is.
  await page.goto(`/settings/bases/${base}`);
  await page.locator("#label:visible").fill(name("office 2"));
  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForURL(/\/settings\/bases$/);
  expect(await chief()).toBe(cini);
});

test("arrived, and it still goes on: attended shows chosen, and can be said or refused by hand", async ({ browser }) => {
  test.setTimeout(180_000);
  const p = await id(`INSERT INTO "programmes" ("id","title","kind","startsAt","endsAt","updatedAt") VALUES (uuidv7(), $1, 'parliament', ${NOW} - interval '2 hours', ${NOW} + interval '5 hours', now()) RETURNING "id"`, [name("sitting")]);
  await row(`INSERT INTO "trips" ("id","programmeId","updatedAt") VALUES (uuidv7(), $1::uuid, now())`, [p]);
  const stored = async () => (await row(`SELECT "status" AS s FROM "programmes" WHERE "id" = $1::uuid`, [p]))[0].s;
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const attended = page.getByRole("button", { name: "Attended", exact: true }).filter({ visible: true });
  await page.goto(`/programmes/${p}`);
  await expect(attended).toHaveAttribute("aria-pressed", "false");
  await row(`UPDATE "trips" SET "departedAt" = ${NOW} - interval '3 hours', "arrivedAt" = ${NOW} - interval '100 minutes' WHERE "programmeId" = $1::uuid`, [p]);
  await page.reload();
  await expect(attended).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Arrived. It is kept as attended when it is over.")).toBeVisible();
  expect(await stored()).toBe("planned");
  await attended.click();
  await expect.poll(stored).toBe("attended");
  await expect(attended).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("It is kept as attended when it is over.")).toHaveCount(0);
  // Taken away by hand: it is not shown as attended again.
  await attended.click();
  await page.getByRole("button", { name: "OK" }).click();
  await expect.poll(stored).toBe("planned");
  await expect(attended).toHaveAttribute("aria-pressed", "false");
  clean();
});

test("the Executive's name goes along to their own row and login, and to nobody else's", async ({ browser }) => {
  test.setTimeout(240_000);
  const real = (await row(`SELECT "name" FROM "member" WHERE "id" = 1`))[0].name;
  const person = (x: string, more = "") => id(`INSERT INTO "people" ("id","name","role","isMember","updatedAt") VALUES (uuidv7(), $1, 'staff', ${more || "NULL"}, now()) RETURNING "id"`, [name(x)]);
  const of = async (x: string) => (await row(`SELECT "name" AS n, "isMember" AS m FROM "people" WHERE "id" = $1::uuid`, [x]))[0];
  // Rows other tests left as the Executive stay out of this.
  await row(`UPDATE "people" SET "isMember" = NULL WHERE "isMember"`);
  try {
    const [own, same, other] = [await person("Own", "true"), await person("Deepa"), await person("Eby")];
    await row(`UPDATE "member" SET "name" = $1 WHERE "id" = 1`, [name("Deepa")]);
    const page = await signedInPage(browser, "two");
    const save = async (to: string) => {
      await page.goto("/settings/member");
      await page.getByLabel("Name", { exact: true }).fill(to);
      await page.locator("form:visible").filter({ has: page.locator("#name") }).getByRole("button", { name: "Save", exact: true }).click();
    };
    // Somebody who only has the same name keeps theirs; the row that is the Executive goes along, and the history says so.
    await save(name("Deepa K"));
    await page.waitForURL(/\/settings\?tab=office$/);
    expect(await of(own)).toEqual({ n: name("Deepa K"), m: true });
    expect(await of(same)).toEqual({ n: name("Deepa"), m: null });
    expect(await row(`SELECT 1 FROM "audit_logs" WHERE "entityId" = $1 AND "action" = 'person.update'`, [own])).toHaveLength(1);
    // A sign is no name, and stands for no other name.
    await save("%");
    await expect(page.locator(".form-answer[role=alert]:visible")).toBeVisible();
    await row(`UPDATE "member" SET "name" = $1 WHERE "id" = 1`, [name("%")]);
    await page.goto(`/settings/people/${other}`);
    await expect(page.locator("#name:visible")).toBeVisible();
    await expect(page.getByText("Name and photo are there.")).toHaveCount(0);
    // An office login makes nobody the Executive.
    await forge(page, { memberAsked: "1", isMember: "1" });
    await page.locator("#designation:visible").fill("Clerk");
    await page.getByRole("button", { name: "Save", exact: true }).first().click();
    await expect(page.getByText("Saved.").first()).toBeVisible();
    expect((await of(other)).m).not.toBe(true);
  } finally {
    await row(`UPDATE "member" SET "name" = $1 WHERE "id" = 1`, [real]);
    await row(`UPDATE "people" SET "isMember" = NULL WHERE "name" LIKE 'E2E T37 %'`);
  }
});
