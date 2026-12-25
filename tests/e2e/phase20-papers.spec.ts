import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// Papers of a vehicle and the licence of a driver (DECISIONS 55).

const tag = Math.random().toString(36).slice(2, 8);
const name = (s: string) => `E2E T20 ${s} ${tag}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const ist = (days: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + days * 86_400_000));
const dmy = (k: string) => k.split("-").reverse().join("/");
const jpg = (r: number) => sharp({ create: { width: 300, height: 200, channels: 3, background: { r, g: 90, b: 40 } } }).jpeg().withExif({ IFD0: { Copyright: "hidden-note" } }).toBuffer();
test.use({ actionTimeout: 20_000 });
test.afterAll(async () => {
  await row(`DELETE FROM "vehicle_papers" WHERE "vehicleId" IN (SELECT "id" FROM "vehicles" WHERE "name" LIKE 'E2E T20 %')`);
  await row(`DELETE FROM "vehicles" WHERE "name" LIKE 'E2E T20 %'`);
  await row(`DELETE FROM "people" WHERE "name" LIKE 'E2E T20 %'`);
});

test("a new vehicle goes on to its papers: added once, renewed, opened, taken off", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.goto("/settings/people/new?kind=vehicle");
  await page.getByLabel("Name", { exact: true }).fill(name("car"));
  await page.getByRole("button", { name: "Add a vehicle" }).dblclick();
  await page.waitForURL(/\/vehicle\/[0-9a-f-]+$/);
  const id = page.url().split("/").at(-1)!;
  const papers = () => row(`SELECT "id", "kind", "label", "validUntil"::text AS "until", "storageKey" AS "key", "version" FROM "vehicle_papers" WHERE "vehicleId" = $1::uuid ORDER BY "createdAt"`, [id]);
  const line = (n: string) => page.locator(".paper-row").filter({ hasText: n });
  const sheet = page.locator("dialog.sheet[open]");
  const save = () => sheet.getByRole("button", { name: "Save", exact: true });
  for (const n of ["Insurance", "Pollution", "Fitness", "Tax"]) await expect(line(n)).toContainText("Not added");

  // Nothing filled in: refused. Then a day and a photo; a double tap makes one.
  await page.getByRole("button", { name: "Add: Insurance" }).click();
  await save().click();
  await expect(sheet.getByRole("alert")).toHaveText("Add the last day, or a photo or PDF.");
  expect(await papers()).toHaveLength(0);
  await sheet.getByLabel("Valid until").fill(ist(10));
  await sheet.locator("#file").setInputFiles({ name: "policy.jpg", mimeType: "image/jpeg", buffer: await jpg(200) });
  await save().dblclick();
  await expect(line("Insurance")).toContainText(`Valid until ${dmy(ist(10))}`);
  await expect(sheet).toHaveCount(0);
  let all = await papers();
  expect(all).toHaveLength(1);
  const first = all[0];

  // The photo opens for an office login only, without what was hidden in it.
  const url = `/api/files/${first.id}`;
  const got = await page.request.get(url);
  expect(got.status()).toBe(200);
  expect(got.headers()["content-type"]).toBe("image/jpeg");
  expect(got.headers()["content-security-policy"]).toContain("sandbox");
  expect((await got.body()).toString("latin1")).not.toContain("hidden-note");
  const out = await browser.newContext();
  expect((await out.request.get(new URL(url, page.url()).href)).status()).toBe(401);
  await out.close();

  // Renewed: the same row, a new day and file; the old photo is no longer kept.
  await page.getByRole("button", { name: "Change: Insurance" }).click();
  await expect(sheet.getByLabel("Valid until")).toHaveValue(ist(10));
  await sheet.getByLabel("Valid until").fill(ist(400));
  await sheet.locator("#file").setInputFiles({ name: "new.jpg", mimeType: "image/jpeg", buffer: await jpg(20) });
  await save().click();
  await expect(line("Insurance")).toContainText(dmy(ist(400)));
  all = await papers();
  expect(all).toHaveLength(1);
  expect(all[0].id).toBe(first.id);
  expect(all[0].key).not.toBe(first.key);

  // Changed by somebody else meanwhile: refused, nothing is overwritten.
  await page.getByRole("button", { name: "Change: Insurance" }).click();
  await row(`UPDATE "vehicle_papers" SET "version" = "version" + 1, "validUntil" = $2::date WHERE "id" = $1::uuid`, [first.id, ist(500)]);
  await sheet.getByLabel("Valid until").fill(ist(600));
  await save().click();
  await expect(sheet.getByRole("alert")).toBeVisible();
  expect((await papers())[0].until).toBe(ist(500));

  // One that is over, another paper with its own name, and a page dressed up as a photo.
  await page.reload();
  await page.getByRole("button", { name: "Add: Pollution" }).click();
  await sheet.getByLabel("Valid until").fill(ist(-1));
  await save().click();
  await expect(line("Pollution")).toContainText(`Over since ${dmy(ist(-1))}`);
  await page.getByRole("button", { name: "Add another paper" }).click();
  await sheet.getByLabel("What paper is it").fill("Permit");
  await sheet.locator("#file").setInputFiles({ name: "x.jpg", mimeType: "image/jpeg", buffer: Buffer.from("<script>alert(1)</script>") });
  await save().click();
  await expect(sheet.getByRole("alert")).toBeVisible();
  expect(await papers()).toHaveLength(2);
  await sheet.getByRole("button", { name: "Remove" }).click();
  await sheet.getByLabel("Valid until").fill(ist(100));
  await save().click();
  await expect(line("Permit")).toBeVisible();

  // The list says which vehicle needs a look.
  await page.goto("/settings/people");
  await expect(page.getByRole("link", { name: new RegExp(name("car")) })).toContainText("Papers: over");

  // Renewed by somebody else while the page was open: not taken off.
  await page.goto(`/settings/people/vehicle/${id}`);
  await row(`UPDATE "vehicle_papers" SET "version" = "version" + 1 WHERE "vehicleId" = $1::uuid AND "kind" = 'pollution'`, [id]);
  await page.getByRole("button", { name: "Take off: Pollution" }).click();
  await page.getByRole("alertdialog", { name: "Remove this?" }).getByRole("button", { name: "OK" }).click();
  await expect(page.locator(".form-answer.is-error:visible, [role=alert]:visible").first()).toBeVisible();
  expect(await papers()).toHaveLength(3);

  // Taken off after a question.
  await page.reload();
  await page.getByRole("button", { name: "Take off: Pollution" }).click();
  expect(await papers()).toHaveLength(3);
  await page.getByRole("alertdialog", { name: "Remove this?" }).getByRole("button", { name: "OK" }).click();
  await expect(line("Pollution")).toContainText("Not added");
  expect(await papers()).toHaveLength(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  clean();
});

test("a guest driver's licence: number and last day, sealed, gone when they no longer drive", async ({ browser }) => {
  test.setTimeout(200_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const who = () => row(`SELECT "id", "licenceSealed" AS "no", "licenceUntil"::text AS "until" FROM "people" WHERE "name" = $1`, [name("guest")]);
  await page.goto("/settings/people/new?kind=person");
  await page.getByLabel("Name", { exact: true }).fill(name("guest"));
  await page.getByLabel("Guest", { exact: false }).check();
  await expect(page.locator("#licence")).toHaveCount(0);
  await page.getByLabel("Drives a vehicle").check();
  await page.locator("#licence").fill("no number");
  await page.locator("#licenceUntil").fill(ist(5));
  await page.getByRole("button", { name: "Add a person" }).click();
  await expect(page.locator(".form-answer.is-error")).toContainText("Check the licence number");
  expect(await who()).toHaveLength(0);
  await page.locator("#licence").fill("kl02 20110012345");
  await page.getByRole("button", { name: "Add a person" }).dblclick();
  await page.waitForURL(/\/settings\/people$/);
  await expect(page.getByRole("link", { name: new RegExp(name("guest")) })).toContainText(`Licence: ends ${dmy(ist(5))}`);
  const [made] = await who();
  expect(String(made.no)).not.toContain("20110012345");
  expect(made.until).toBe(ist(5));

  await page.goto(`/settings/people/${made.id}`);
  await expect(page.locator("#licence")).toHaveValue("KL02 20110012345");
  await page.locator("#licence").fill("KL02 20119999999");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await who())[0].no).not.toBe(made.no);
  const history = JSON.stringify(await row(`SELECT "summary", "before", "after" FROM "audit_logs" WHERE "entityId" = $1`, [made.id]));
  expect(history).toContain("licence changed");
  expect(history).not.toMatch(/20110012345|20119999999/);

  await page.goto(`/settings/people/${made.id}`);
  await page.getByLabel("Drives a vehicle").uncheck();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await who())[0].no).toBeNull();
  expect((await who())[0].until).toBeNull();
  clean();
});
