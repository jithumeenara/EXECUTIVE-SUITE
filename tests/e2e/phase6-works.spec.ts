import { expect, test } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// Works of a fund (phase 6): the Meenara stadium example of the brief (₹1,00,000), a file that is
// held too long, added days, file moves, bill passed for less, and the refusals: a second tap, an
// old page, a bad amount, a category in use, a visitor without a login, and text that looks like HTML.

const tag = Date.now().toString(36);
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);

/** Today in IST and the financial year it belongs to. */
function todayIst() {
  const d = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const [y, m] = d.split("-").map(Number);
  return { day: d, fy: m >= 4 ? y : y - 1 };
}
const daysAgo = (n: number) => new Date(Date.now() + 330 * 60_000 - n * 86_400_000).toISOString().slice(0, 10);

test("a work from adding to bill passed, with the fund's figures", async ({ browser }) => {
  test.setTimeout(400_000);
  const { fy } = todayIst();
  await row(`INSERT INTO "member" ("id","name","post","honorific","seat","termFrom","termTo","updatedAt") VALUES (1,'E2E Member','MLA','sir','E2E','2025-06-01','2030-05-31', now()) ON CONFLICT ("id") DO NOTHING`);
  const member = (await row(`SELECT "termTo"::text AS "to" FROM "member" WHERE "id" = 1`))[0];
  test.skip(String(member.to) < todayIst().day, "The e2e member's term is over");

  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);

  // The nine stages, once.
  await page.goto("/settings/stages");
  // The page streams in: wait for its list or its empty state before looking for the button.
  await expect(page.locator(".fs-add:visible")).toBeVisible();
  const nine = page.getByRole("button", { name: "Add the nine usual stages" });
  if (await nine.isVisible()) {
    await nine.click();
    await expect.poll(async () => Number((await row(`SELECT count(*)::int AS n FROM "work_stages"`))[0].n)).toBeGreaterThanOrEqual(9);
  }
  const stageOf = async (mark: string) => String((await row(`SELECT "id" FROM "work_stages" WHERE "mark" = $1`, [mark]))[0].id);
  const recommend = await stageOf("recommend");
  const sanction = await stageOf("sanction");
  const billPassed = await stageOf("billPassed");
  await row(`UPDATE "work_stages" SET "active" = true WHERE "id" = ANY($1::uuid[])`, [[recommend, sanction, billPassed]]);
  await row(`UPDATE "work_stages" SET "alertDays" = 6 WHERE "id" = $1::uuid`, [recommend]);

  // A fund of ₹40,00,000 this year with a Sports category of ₹10,00,000, and an officer.
  const fundName = `E2E Asset fund ${tag}`;
  const fundId = String((await row(`INSERT INTO "funds" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [fundName]))[0].id);
  await row(`INSERT INTO "fund_years" ("fundId","fy","amount") VALUES ($1::uuid, $2, 400000000)`, [fundId, fy]);
  const catId = String((await row(`INSERT INTO "fund_categories" ("id","fundId","name","amount","updatedAt") VALUES (gen_random_uuid(), $1::uuid, $2, 100000000, now()) RETURNING "id"`, [fundId, `Sports ${tag}`]))[0].id);
  const officer = `Assistant Engineer ${tag}`;
  const officerId = String((await row(`INSERT INTO "officers" ("id","name","office","updatedAt") VALUES (gen_random_uuid(), $1, 'PWD sub division', now()) RETURNING "id"`, [officer]))[0].id);

  // 1. Add the Meenara indoor stadium, ₹1,00,000, at "recommended". A double tap adds it once.
  const work = `Meenara indoor stadium ${tag}`;
  await page.goto(`/fund/work/new?category=${catId}`);
  await page.getByLabel("Name of the work").fill(work);
  await page.getByLabel("Amount (₹)").fill("abc");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator(".form-answer[role=alert]")).toHaveText("Check the amount.");
  await page.getByLabel("Amount (₹)").fill("1,00,000");
  await page.getByLabel("Stage now").selectOption(recommend);
  await page.locator(`input[name=officerId][value="${officerId}"]`).check();
  await page.getByRole("button", { name: "Add", exact: true }).dblclick();
  await page.waitForURL(/\/fund\/work\/[0-9a-f-]{36}$/, { timeout: 45_000 });
  const works = await row(`SELECT "id", "sanctioned"::text AS s, "fy" FROM "works" WHERE "name" = $1`, [work]);
  expect(works).toHaveLength(1);
  expect(works[0].s).toBe("10000000");
  expect(Number(works[0].fy)).toBe(fy);
  const workId = String(works[0].id);
  expect(await row(`SELECT 1 FROM "audit_logs" WHERE "action" = 'work.create' AND "entityId" = $1`, [workId])).toHaveLength(1);

  // 2. The fund page: ₹40,00,000 − ₹1,00,000 = ₹39,00,000 left; ₹1,00,000 still needed.
  await page.goto(`/fund?fund=${fundId}`);
  await expect(page.locator(".fund-bal b:visible")).toHaveText("₹39,00,000");
  await expect(page.locator(".fund-kv:visible")).toContainText("₹1,00,000");
  await page.goto(`/fund/category/${catId}`);
  await expect(page.locator(".fund-bal b:visible")).toHaveText("₹9,00,000");

  // 3. Held 8 days at a 6-day stage: not moving, and it needs attention on the fund page.
  await row(`UPDATE "work_moves" SET "onDay" = $2::date WHERE "workId" = $1::uuid`, [workId, daysAgo(8)]);
  await page.goto(`/fund?fund=${fundId}`);
  const card = page.locator(".work-card:visible", { hasText: work });
  await expect(card).toContainText("8 days");
  await expect(card).toHaveClass(/st-ask/);

  // 4. Add 7 days: moving again. The page shown before the days were added cannot add them twice.
  await page.goto(`/fund/work/${workId}`);
  const old = await browser.newPage({ storageState: await page.context().storageState() });
  await old.goto(`/fund/work/${workId}`);
  await page.getByRole("button", { name: "Add days" }).click();
  await page.getByRole("button", { name: "7", exact: true }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator(".form-answer.is-ok:visible")).toHaveText("Days added.");
  await old.getByRole("button", { name: "Add days" }).click();
  await old.getByRole("button", { name: "Add", exact: true }).click();
  await expect(old.locator(".form-answer[role=alert]:visible")).toHaveText("Somebody changed this meanwhile. Look again and retry.");
  expect(Number((await row(`SELECT coalesce(sum(e."days"),0)::int AS n FROM "work_extensions" e JOIN "work_moves" m ON m."id" = e."moveId" WHERE m."workId" = $1::uuid`, [workId]))[0].n)).toBe(7);
  await page.reload();
  await expect(page.locator(".work-pill:visible")).toHaveText("Moving");

  // 5. The file moved to sanction (a second tap records one move), then an old page is refused.
  await old.reload();
  await page.getByRole("button", { name: "File moved" }).click();
  await page.getByLabel("Stage", { exact: true }).selectOption(sanction);
  await page.getByRole("button", { name: "Save", exact: true }).dblclick();
  await expect(page.locator(".form-answer.is-ok:visible")).toHaveText("Saved. The day count starts again.");
  await expect.poll(async () => Number((await row(`SELECT count(*)::int AS n FROM "work_moves" WHERE "workId" = $1::uuid`, [workId]))[0].n)).toBe(2);
  await old.getByRole("button", { name: "File moved" }).click();
  await old.getByRole("button", { name: "Save", exact: true }).click();
  await expect(old.locator(".form-answer[role=alert]:visible")).toHaveText("Somebody changed this meanwhile. Look again and retry.");
  await old.close();

  // 6. Bill passed for ₹90,000: the ₹10,000 not spent goes back to the balance (₹39,10,000).
  await page.reload();
  await page.getByRole("button", { name: "File moved" }).click();
  await page.getByLabel("Stage", { exact: true }).selectOption(billPassed);
  await page.getByLabel("Spent so far (₹)").fill("90,000");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".form-answer.is-ok:visible")).toBeVisible();
  await page.goto(`/fund?fund=${fundId}`);
  await expect(page.locator(".fund-bal b:visible")).toHaveText("₹39,10,000");

  // 7. A category with a work cannot be removed.
  await page.goto(`/settings/funds/${fundId}/categories/${catId}`);
  await expect(page.getByText(/use it, so it cannot be removed/)).toBeVisible();

  // 8. Text that looks like HTML stays text.
  const odd = `<img src=x onerror=alert(1)> ${tag}`;
  let dialog = false;
  page.on("dialog", (d) => {
    dialog = true;
    void d.dismiss();
  });
  await page.goto(`/fund/work/${workId}/edit`);
  await page.getByLabel("Note").fill(odd);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL(new RegExp(`/fund/work/${workId}$`));
  await page.getByRole("tab", { name: "Details" }).click();
  await expect(page.getByText(odd)).toBeVisible();
  expect(dialog).toBe(false);

  // 8b. Documents: a PDF kept once after a double tap, opened only with a login; a page that is not
  // a file is refused by its bytes, whatever its name says.
  await page.goto(`/fund/work/${workId}?tab=docs`);
  await page.getByRole("button", { name: "Add a document" }).click();
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
  await page.locator("dialog[open] input[type=file]").setInputFiles({ name: `order-${tag}.pdf`, mimeType: "application/pdf", buffer: pdf });
  await page.locator("dialog[open]").getByRole("button", { name: "Upload", exact: true }).dblclick();
  await expect(page.locator("dialog[open]").getByText("File added.")).toBeVisible();
  const docs = await row(`SELECT "id" FROM "work_files" WHERE "workId" = $1::uuid`, [workId]);
  expect(docs).toHaveLength(1);
  await page.locator("dialog[open]").getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText(`order-${tag}.pdf`)).toBeVisible();
  const docUrl = `/api/files/${String(docs[0].id)}`;
  expect((await page.request.get(docUrl)).status()).toBe(200);
  // Too big is said before anything is sent (over 6 MB the server would not answer at all).
  await page.getByRole("button", { name: "Add a document" }).click();
  await page.locator("dialog[open] input[type=file]").setInputFiles({ name: "big.pdf", mimeType: "application/pdf", buffer: Buffer.concat([pdf, Buffer.alloc(6_500_000, 32)]) });
  await page.locator("dialog[open]").getByRole("button", { name: "Upload", exact: true }).click();
  await expect(page.locator("dialog[open]").getByText("The file is too big (5 MB at most).")).toBeVisible();
  await page.locator("dialog[open]").getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Add a document" }).click();
  await page.locator("dialog[open] input[type=file]").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from("<html><script>alert(1)</script></html>") });
  await page.locator("dialog[open]").getByRole("button", { name: "Upload", exact: true }).click();
  await expect(page.locator("dialog[open]").getByRole("alert")).toBeVisible();
  expect(await row(`SELECT "id" FROM "work_files" WHERE "workId" = $1::uuid`, [workId])).toHaveLength(1);
  await page.locator("dialog[open]").getByRole("button", { name: "Cancel" }).click();

  // 9. Taken off: gone from the pages, kept in the database and the history.
  await page.getByRole("button", { name: "Take this work off" }).click();
  await page.getByRole("button", { name: "Take off", exact: true }).click();
  await page.waitForURL(/\/fund$/);
  expect((await row(`SELECT "removedAt" FROM "works" WHERE "id" = $1::uuid`, [workId]))[0].removedAt).not.toBeNull();
  await page.goto(`/fund/work/${workId}`);
  await expect(page.getByRole("heading", { name: work })).toHaveCount(0);
  // A document of a work taken off is no longer served.
  expect((await page.request.get(docUrl)).status()).toBe(404);
  clean();

  // 10. Without a login the work page and the fund page go to the sign-in page.
  const visitor = await browser.newPage();
  await visitor.goto(`/fund/work/${workId}`);
  await expect(visitor).toHaveURL(/\/login/);
  await visitor.goto("/fund");
  await expect(visitor).toHaveURL(/\/login/);
  expect((await visitor.request.get(docUrl)).status()).toBe(401);
  await visitor.close();
});
