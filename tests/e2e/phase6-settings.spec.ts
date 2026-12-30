import { expect, test } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// Settings for funds (phase 6): a fund with yearly amounts, categories and their order, the nine
// stages, an officer with a phone, an election period, and money spent before the app.

const tag = Date.now().toString(36);

test("funds, categories, stages, officers, election period, earlier spending", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);

  // A member and term are needed first (the e2e database may have none).
  await row(
    `INSERT INTO "member" ("id","name","post","honorific","seat","termFrom","termTo","updatedAt") VALUES (1,'E2E Member','MLA','sir','E2E','2025-06-01','2030-05-31', now()) ON CONFLICT ("id") DO NOTHING`,
  );

  // 1. A fund with two yearly amounts.
  const fund = `E2E Fund ${tag}`;
  await page.goto("/settings/funds/new");
  await page.getByLabel("Name of the fund").fill(fund);
  const amounts = page.getByLabel(/^Amount for /);
  // Nothing is chosen for the office: until it says what an amount is for, no amount is asked or saved.
  await expect(amounts).toHaveCount(0);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".form-answer[role=alert]")).toHaveText("Choose what the amount is for.");
  await page.getByText("Each year", { exact: true }).click();
  await amounts.nth(0).fill("40,00,000");
  await amounts.nth(1).fill("30,00,000");
  await expect(page.locator(".fs-worked")).toContainText("2 years");
  await page.getByRole("button", { name: "Save", exact: true }).dblclick();
  await page.waitForURL(/\/settings\/funds\/[0-9a-f-]{36}$/, { timeout: 45_000 });
  const made = await row(`SELECT "id" FROM "funds" WHERE "name" = $1`, [fund]);
  expect(made).toHaveLength(1);
  const id = String(made[0].id);
  const years = await row(`SELECT "amount" FROM "fund_years" WHERE "fundId" = $1::uuid ORDER BY "fy"`, [id]);
  expect(years.map((y) => String(y.amount))).toEqual(["400000000", "300000000"]);

  // It shows on the Settings home and the amount is shown in Indian grouping.
  await page.goto("/settings?tab=funds");
  await expect(page.getByRole("link", { name: new RegExp(fund) }).first()).toBeVisible();
  await page.goto(`/settings/funds/${id}`);
  await expect(page.locator("input[name^=y]:visible").first()).toHaveValue("40,00,000");

  // 2. Two categories, then reorder.
  const a = `E2E Cat A ${tag}`;
  const b = `E2E Cat B ${tag}`;
  await page.goto(`/settings/funds/${id}/categories`);
  for (const name of [a, b]) {
    await page.getByLabel("Name", { exact: true }).fill(name);
    await page.getByRole("button", { name: "Add a category" }).click();
    await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  }
  const order = async () => (await row(`SELECT "name" FROM "fund_categories" WHERE "fundId" = $1::uuid ORDER BY "position"`, [id])).map((r) => String(r.name));
  expect(await order()).toEqual([a, b]);
  await page.getByRole("button", { name: `Move down: ${a}` }).click();
  await expect.poll(order).toEqual([b, a]);

  // 3. Money spent before the app, by total: a part over its total is refused.
  await page.goto(`/settings/funds/${id}/earlier`);
  await page.getByRole("button", { name: "Total only" }).click();
  await page.locator("#totalAll:visible").fill("1,000");
  await page.locator("#totalThisYear:visible").fill("2,000");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".form-answer[role=alert]")).toHaveText("A part cannot be more than its total.");
  await page.locator("#totalThisYear:visible").fill("500");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".form-answer.is-ok")).toBeVisible();
  const early = await row(`SELECT "mode", "totalAll", "totalThisYear" FROM "fund_earlier" WHERE "fundId" = $1::uuid`, [id]);
  expect(early).toHaveLength(1);
  expect(early[0].mode).toBe("total");
  expect(String(early[0].totalAll)).toBe("100000");

  // 4. The nine usual stages (only when there are none yet).
  await page.goto("/settings/stages");
  // The page streams in: wait for its list or its empty state before looking for the button.
  await expect(page.locator(".fs-add:visible")).toBeVisible();
  const nine = page.getByRole("button", { name: "Add the nine usual stages" });
  if (await nine.isVisible()) {
    await nine.click();
    await expect(page.locator(".fs-row:visible")).toHaveCount(9);
  }
  expect(Number((await row(`SELECT count(*)::int AS n FROM "work_stages"`))[0].n)).toBeGreaterThanOrEqual(9);

  // 4b. One tap moves a stage one place: the same tap from a page shown before is refused.
  const names = async () => (await row(`SELECT "name" FROM "work_stages" WHERE "removedAt" IS NULL ORDER BY "position", "name"`)).map((r) => String(r.name));
  const shown = await names();
  const old = await browser.newPage({ storageState: await page.context().storageState() });
  await old.goto("/settings/stages");
  await expect(old.locator(".fs-add:visible")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: `Move up: ${shown[1]}`, exact: true }).click();
  await expect.poll(names).toEqual([shown[1], shown[0], ...shown.slice(2)]);
  await old.getByRole("button", { name: `Move up: ${shown[1]}`, exact: true }).click();
  await expect(old.getByRole("alert")).toBeVisible();
  expect(await names()).toEqual([shown[1], shown[0], ...shown.slice(2)]);
  await old.close();
  await page.reload();
  await page.getByRole("button", { name: `Move down: ${shown[1]}`, exact: true }).click();
  await expect.poll(names).toEqual(shown);

  // 5. An officer with a phone: the phone is sealed and shown back on the edit page.
  const officer = `E2E Officer ${tag}`;
  await page.goto("/settings/officers/new");
  await page.getByLabel("Name or post").fill(officer);
  await page.getByLabel("Phone").fill("+91 98470 12345");
  await page.getByRole("button", { name: "Add an officer" }).click();
  await page.waitForURL(/\/settings\/officers$/, { timeout: 45_000 });
  await expect(page.getByRole("link", { name: new RegExp(officer) })).toBeVisible();
  const o = await row(`SELECT "id", "phoneSealed" FROM "officers" WHERE "name" = $1`, [officer]);
  expect(o).toHaveLength(1);
  expect(String(o[0].phoneSealed)).not.toContain("98470");
  await page.goto(`/settings/officers/${String(o[0].id)}`);
  await expect(page.getByLabel("Phone")).toHaveValue("+91 98470 12345");

  // 6. An election period: add, then remove.
  await page.goto("/settings/election");
  // A period of years is a typing slip.
  await page.locator("input[name=from]:visible").fill("2099-01-01");
  await page.locator("input[name=to]:visible").fill("2100-12-31");
  await page.getByRole("button", { name: "Add an election period" }).click();
  await expect(page.getByText("An election period lasts at most a year. Check the dates.")).toBeVisible();
  await page.locator("input[name=from]:visible").fill("2099-01-01");
  await page.locator("input[name=to]:visible").fill("2099-01-10");
  await page.getByRole("button", { name: "Add an election period" }).click();
  await expect(page.getByText("01/01/2099 – 10/01/2099")).toBeVisible();
  await page.getByRole("button", { name: "Remove: 01/01/2099 – 10/01/2099" }).click();
  await page.getByRole("alertdialog", { name: "Remove this?" }).getByRole("button", { name: "OK" }).click();
  await expect(page.getByText("01/01/2099 – 10/01/2099")).toHaveCount(0);

  clean();
});
