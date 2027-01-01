import { expect, test } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// Phase 7: a file goes to the Assistant Engineer's office and back and the timeline shows it; a
// category's own stage list; one work's own added and skipped stages with dates and instalments;
// and the refusals: an old page, a marked stage, a stage in use.

const tag = Date.now().toString(36);
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const ist = (n = 0) => new Date(Date.now() + 330 * 60_000 + n * 86_400_000).toISOString().slice(0, 10);
const fyNow = () => {
  const [y, m] = ist().split("-").map(Number);
  return m >= 4 ? y : y - 1;
};

test("stages: to the office and back, own lists, dates and instalments", async ({ browser }) => {
  test.setTimeout(400_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const stages = async () => row(`SELECT "id", "name", "mark" FROM "work_stages" WHERE "active" AND "usual" ORDER BY "position", "name"`);
  const before = await stages();
  test.skip(before.length < 9, "the nine stages come from phase6-settings");
  const fundId = String((await row(`INSERT INTO "funds" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [`E2E Stage fund ${tag}`]))[0].id);
  await row(`INSERT INTO "fund_years" ("fundId","fy","amount") VALUES ($1::uuid, $2, 400000000)`, [fundId, fyNow()]);
  const catId = String((await row(`INSERT INTO "fund_categories" ("id","fundId","name","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, now()) RETURNING "id"`, [fundId, `Health ${tag}`]))[0].id);
  const ae = `Assistant Engineer ${tag}`;
  const mla = `Our office ${tag}`;
  for (const n of [ae, mla]) await row(`INSERT INTO "officers" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now())`, [n]);

  // 1. A stage only for some categories: not in the usual list; the category takes it, in its order.
  const medical = `Medical board ${tag}`;
  await page.goto("/settings/stages/new");
  await page.getByLabel("Name", { exact: true }).fill(medical);
  await page.getByLabel("In the usual list").uncheck();
  await page.getByRole("button", { name: "Add a stage" }).click();
  await page.waitForURL(/\/settings\/stages$/);
  const medicalId = String((await row(`SELECT "id" FROM "work_stages" WHERE "name" = $1 AND NOT "usual"`, [medical]))[0].id);
  const unmarked = before.filter((s) => !s.mark).map((s) => ({ id: String(s.id), name: String(s.name) }));
  const estimate = unmarked[0];
  const tender = unmarked[1];

  const listUrl = `/settings/funds/${fundId}/categories/${catId}/stages`;
  const old = await page.context().newPage();
  await old.goto(listUrl);
  await old.getByLabel("Its own list").check();
  await page.goto(listUrl);
  await page.getByLabel("Its own list").check();
  await page.getByRole("checkbox", { name: medical }).check();
  await page.getByRole("checkbox", { name: tender.name }).uncheck();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL(new RegExp(`/categories/${catId}$`));
  const own = (await row(`SELECT "stageId" FROM "fund_category_stages" WHERE "categoryId" = $1::uuid`, [catId])).map((r) => String(r.stageId));
  expect(own).toContain(medicalId);
  expect(own).not.toContain(tender.id);
  for (const s of before.filter((x) => x.mark)) expect(own).toContain(String(s.id));
  await old.getByRole("button", { name: "Save", exact: true }).click();
  await expect(old.getByRole("alert")).toBeVisible();
  await old.close();

  // 2. A work of this category is offered this list only.
  await page.goto(`/fund/work/new?category=${catId}`);
  const now = page.getByLabel("Stage now");
  await expect(now.locator("option", { hasText: medical })).toHaveCount(1);
  await expect(now.locator(`option[value="${tender.id}"]`)).toHaveCount(0);
  await page.getByLabel("Name of the work").fill(`Clinic ${tag}`);
  await page.getByLabel("Amount (₹)").fill("1,00,000");
  await now.selectOption(String(before[0].id));
  // Several officers for a stage (DECISIONS 71): a tick instead of a list.
  await page.locator(".officers:visible .fs-check", { hasText: mla }).locator("input").check();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.waitForURL(/\/fund\/work\/[0-9a-f-]{36}$/, { timeout: 45_000 });
  const workId = page.url().split("/").pop()!;
  const sheet = page.locator("dialog[open]");

  // 3. Expected date and instalment on a coming stage; an old page is refused; sums do not change.
  const stale = await page.context().newPage();
  await stale.goto(`/fund/work/${workId}`);
  const coming = (p: typeof page, name: string) => p.locator(".work-e.fut button", { hasText: name });
  await expect(coming(stale, medical)).toBeVisible();
  await coming(page, medical).click();
  await sheet.getByLabel("Expected on").fill(ist(20));
  await sheet.getByLabel("Amount for this stage (₹)").fill("1,20,000");
  await sheet.getByRole("button", { name: "Save", exact: true }).dblclick();
  await expect(coming(page, medical)).toContainText("₹1,20,000");
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Planned for the stages: ₹1,20,000")).toBeVisible();
  await expect(page.getByText("The stages together are ₹20,000 more than the work's amount.")).toBeVisible();
  await coming(stale, medical).click();
  await stale.locator("dialog[open]").getByLabel("Amount for this stage (₹)").fill("5");
  await stale.locator("dialog[open]").getByRole("button", { name: "Save", exact: true }).click();
  await expect(stale.locator("dialog[open]").getByRole("alert")).toBeVisible();
  await stale.close();
  expect((await row(`SELECT "amount"::text AS a FROM "work_stage_plans" WHERE "workId" = $1::uuid`, [workId]))[0].a).toBe("12000000");

  // 3b. A form changed by hand: a marked stage cannot be skipped, a bad id or amount saves nothing.
  const plans = () => row(`SELECT "stageId"::text, "mode", "amount"::text FROM "work_stage_plans" WHERE "workId" = $1::uuid ORDER BY 1`, [workId]);
  const kept = await plans();
  const markedId = String(before.filter((s) => s.mark)[1].id);
  for (const forged of [markedId, "1 OR 1=1", "00000000-0000-0000-0000-000000000000"]) {
    await coming(page, estimate.name).click();
    const skip = sheet.locator("form.quick-form");
    await skip.locator("input[name=stageId]").evaluate((el: HTMLInputElement, v) => (el.value = v), forged);
    await skip.getByRole("button").click();
    await expect(skip.getByRole("alert")).toBeVisible();
    await sheet.getByRole("button", { name: "Cancel" }).click();
  }
  await coming(page, estimate.name).click();
  await sheet.getByLabel("Amount for this stage (₹)").fill("-5");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet.getByRole("alert")).toBeVisible();
  await sheet.getByRole("button", { name: "Cancel" }).click();
  expect(await plans()).toEqual(kept);
  const visitor = await browser.newPage();
  for (const url of [listUrl, `/fund/work/${workId}`, `/settings/stages/${medicalId}`]) {
    await visitor.goto(url);
    await expect(visitor).toHaveURL(/\/login/);
  }
  await visitor.close();

  // 4. Skip a stage and bring it back; add one of the others just for this work; a mark stays.
  await coming(page, estimate.name).click();
  await sheet.getByRole("button", { name: "Skip for this work" }).click();
  await expect(page.locator(".work-skip-row", { hasText: estimate.name })).toBeVisible();
  await expect(coming(page, estimate.name)).toHaveCount(0);
  await page.locator(".work-skip-row", { hasText: estimate.name }).getByRole("button", { name: "Bring back" }).click();
  await expect(coming(page, estimate.name)).toBeVisible();
  const marked = String(before.filter((s) => s.mark)[1].name);
  await coming(page, marked).click();
  await expect(sheet.getByRole("button", { name: "Skip for this work" })).toHaveCount(0);
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Add a stage" }).click();
  await sheet.locator("#plan-stage").selectOption(tender.id);
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(coming(page, tender.name)).toBeVisible();
  await page.reload();

  // 5. The file goes to the AE office and back: three moves, in order, with who recorded each.
  const moved = async (officer: string, stageId: string, count: number) => {
    await page.getByRole("button", { name: "File moved" }).click();
    await sheet.locator("#stageId").selectOption(stageId);
    for (const box of await sheet.locator("input[name=officerId]:checked").all()) await box.uncheck();
    await sheet.locator(".officers .fs-check", { hasText: officer }).locator("input").check();
    await sheet.getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(async () => (await row(`SELECT 1 FROM "work_moves" WHERE "workId" = $1::uuid`, [workId])).length).toBe(count);
    await page.reload();
  };
  await moved(ae, estimate.id, 2);
  await expect(page.locator(".work-hold")).toContainText(ae);
  await moved(mla, estimate.id, 3);
  await expect(page.locator(".work-hold")).toContainText(mla);
  const line = page.locator(".work-e:not(.fut)");
  await expect(line).toHaveCount(3);
  await expect(line.nth(1)).toContainText(ae);
  await expect(line.nth(2)).toContainText(mla);
  for (const i of [0, 1, 2]) await expect(line.nth(i)).toContainText("by ");

  // 5b. The file reaches the stage with the amount: it can still be seen and put right.
  await moved(mla, medicalId, 4);
  const past = page.locator(".work-done-plan", { hasText: medical });
  await expect(past).toContainText("₹1,20,000");
  await past.click();
  await sheet.getByLabel("Amount for this stage (₹)").fill("12,000");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Planned for the stages: ₹12,000")).toBeVisible();

  // 6. A stage with a mark cannot be deleted. One in use goes off the lists and the old moves keep the name; one nothing uses is gone.
  const keeps = String((await row(`SELECT "id" FROM "work_stages" WHERE "mark" = 'billPassed'`))[0].id);
  await page.goto(`/settings/stages/${keeps}`);
  await expect(page.getByText(/This stage cannot be deleted/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete the stage" })).toHaveCount(0);
  const remove = async (id: string, says: RegExp) => {
    await page.goto(`/settings/stages/${id}`);
    await page.getByRole("button", { name: "Delete the stage" }).click();
    const ask = page.getByRole("alertdialog", { name: "Delete this?" });
    await expect(ask).toContainText(says);
    await ask.getByRole("button", { name: "OK" }).dblclick();
    await page.waitForURL(/\/settings\/stages$/);
  };
  // In the middle of the list, so that something comes after it.
  await row(`UPDATE "work_stages" SET "position" = "position" + 1 WHERE "position" >= 1`);
  await row(`UPDATE "work_stages" SET "position" = 1 WHERE "id" = $1::uuid`, [medicalId]);
  await remove(medicalId, /Old file moves keep the name/);
  expect(await row(`SELECT "active", "removedAt" IS NOT NULL AS "gone" FROM "work_stages" WHERE "id" = $1::uuid`, [medicalId])).toEqual([{ active: false, gone: true }]);
  await expect(page.locator(".fs-row:visible").filter({ hasText: medical })).toHaveCount(0);
  await page.goto(`/settings/stages/${medicalId}`);
  await expect(page.locator("#alertDays:visible")).toHaveCount(0);
  // Changing the order of the others does not move the place of the deleted one: its file still finds the same next stage.
  const later = `SELECT count(*)::int AS "n" FROM "work_stages" s, "work_stages" d WHERE d."id" = $1::uuid AND s."removedAt" IS NULL AND s."position" > d."position"`;
  const wasLater = Number((await row(later, [medicalId]))[0].n);
  expect(wasLater).toBeGreaterThan(0);
  await page.goto("/settings/stages");
  const names = () => page.locator(".fs-row:visible").allInnerTexts();
  // Read once the list stands there: "all of them" of a list still on its way is nothing.
  await expect(page.locator(".fs-row:visible").nth(1)).toBeVisible();
  const order = await names();
  await page.getByRole("button", { name: /^Move down: / }).filter({ visible: true }).first().click();
  await expect.poll(async () => (await names())[1]).toBe(order[0]);
  expect(Number((await row(later, [medicalId]))[0].n)).toBe(wasLater);
  await page.getByRole("button", { name: /^Move up: / }).filter({ visible: true }).nth(1).click();
  await expect.poll(async () => (await names())[0]).toBe(order[0]);
  expect(Number((await row(later, [medicalId]))[0].n)).toBe(wasLater);
  // The old work still says where its file was, and the name is free for a new stage.
  await page.goto(`/fund/work/${workId}`);
  await expect(page.getByText(medical).filter({ visible: true }).first()).toBeVisible();
  await page.goto("/settings/stages/new");
  await page.getByLabel("Name", { exact: true }).fill(medical);
  await page.locator("form button.btn-pri").click();
  await page.waitForURL(/\/settings\/stages$/);
  await expect(page.locator(".fs-row:visible").filter({ hasText: medical })).toHaveCount(1);
  const spare = `Spare ${tag}`;
  const spareId = String((await row(`INSERT INTO "work_stages" ("id","name","position","usual","updatedAt") VALUES (gen_random_uuid(), $1, 99, false, now()) RETURNING "id"`, [spare]))[0].id);
  await remove(spareId, /Gone for good/);
  expect(await row(`SELECT 1 FROM "work_stages" WHERE "id" = $1::uuid`, [spareId])).toHaveLength(0);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "action" = 'stage.remove' AND "entityId" = $1`, [spareId])).toHaveLength(1);

  // The database itself refuses what the forms refuse.
  await expect(row(`INSERT INTO "election_periods" ("id","fromDay","toDay","updatedAt") VALUES (gen_random_uuid(), '2090-01-01', '2092-01-01', now())`)).rejects.toThrow(/election_periods_range_check/);
  await expect(row(`UPDATE "works" SET "since" = '0100-01-01' WHERE "id" = $1::uuid`, [workId])).rejects.toThrow(/works_days_check/);
  clean();
});
