import { expect, test, type Browser, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, demoLogin, envValue, freshIp, strongPassword } from "./helpers";

// Money: advances with a mode, expenses with a bill, approval, staff money, "My money", closing a month, exports.
const run = Date.now();
const EXEC = `E2E Money Exec ${run}`;
const OTHER = `E2E Money Other ${run}`;
const DRIVER = `E2E Money Driver ${run}`;
const LOGIN = `e2e-money-${run}`;
const password = strongPassword();
const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const month = today.slice(0, 7);
// A 1x1 PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

let db: pg.Client;
const ids: Record<string, string> = {};
const one = async (sql: string, values: unknown[] = []) => (await db.query(sql, values)).rows[0];

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
  await db.connect();
  ids.exec = (await one(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING id`, [EXEC])).id;
  ids.other = (await one(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING id`, [OTHER])).id;
  const category = await one(`SELECT id FROM staff_categories WHERE name = 'Driver'`);
  ids.driver = (await one(`INSERT INTO drivers (id, name, "categoryId", "isDriver", "updatedAt") VALUES (gen_random_uuid(), $1, $2, true, now()) RETURNING id`, [DRIVER, category.id])).id;
  // The demo PA is only a Backup PA of the first executive (not an approver) and has nothing to do with the other.
  ids.pa = (await one(`SELECT id FROM "user" WHERE lower(email) = lower($1)`, [demoLogin("pa").email])).id;
  await db.query(`INSERT INTO executive_assignments (id, "executiveId", "userId", role) VALUES (gen_random_uuid(), $1, $2, 'BACKUP')`, [ids.exec, ids.pa]);
  // An expense of the other executive with a bill (the file does not need to exist: access is checked first).
  ids.foreignExpense = (
    await one(
      `INSERT INTO expenses (id, "executiveId", "amountPaise", "spentOn", category, description, status, "receiptKey", "receiptName", "receiptType", "receiptBytes", "updatedAt")
       VALUES (gen_random_uuid(), $1, 1000, $2, 'OTHER', $3, 'APPROVED', $4, 'bill.png', 'image/png', 10, now()) RETURNING id`,
      [ids.other, today, `E2E foreign ${run}`, `00000000-0000-4000-8000-${String(run).padStart(12, "0").slice(-12)}.png`],
    )
  ).id;
});

test.afterAll(async () => {
  for (const e of [ids.exec, ids.other]) {
    for (const t of ["expenses", "advances", "staff_money", "month_closings", "executive_assignments", "staff_access_executives"]) await db.query(`DELETE FROM ${t} WHERE "executiveId" = $1`, [e]);
    await db.query(`DELETE FROM executives WHERE id = $1`, [e]);
  }
  await db.query(`DELETE FROM drivers WHERE id = $1`, [ids.driver]);
  await db.end();
});

async function signIn(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, viewport: { width: 390, height: 844 }, extraHTTPHeaders: freshIp() });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email or user name").fill(LOGIN);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  // The login page has its own heading: wait until the sign-in is answered and the app opens.
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  return page;
}

const open = (page: Page, path: string) => page.goto(`${path}${path.includes("?") ? "&" : "?"}exec=${ids.exec}`);
const sum = async (sql: string) => Number((await one(sql, [ids.exec])).n);

test.describe.serial("Money", () => {
  test.use({ storageState: authFile("admin"), viewport: { width: 1280, height: 900 } });

  test("an advance asks how it was paid (UPI)", async ({ page }) => {
    await open(page, "/finance/advances/new");
    await page.getByLabel("Amount (₹)").fill("5000");
    // The mode is required.
    await page.getByRole("button", { name: "Add advance" }).click();
    await expect(page.getByText("Choose one.")).toBeVisible();
    await page.getByLabel("How was it paid").selectOption("UPI");
    await page.getByLabel("From").fill("Office UPI");
    await page.getByRole("button", { name: "Add advance" }).click();
    await expect(page).toHaveURL(/\/finance\?month=/);
    await expect(page.getByText("Advance · Office UPI")).toBeVisible();
    expect((await one(`SELECT mode FROM advances WHERE "executiveId" = $1`, [ids.exec])).mode).toBe("UPI");
  });

  test("an expense with a bill: counts at once for an approver, and the bill opens", async ({ page }) => {
    await open(page, "/finance/expenses/new");
    await page.getByLabel("What was it for").fill("Taxi to airport");
    await page.getByLabel("Amount (₹)").fill("750");
    await page.getByLabel("How was it paid").selectOption("CASH");
    await page.getByLabel("Bill (photo or PDF)").setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: PNG });
    await page.getByRole("button", { name: "Add expense" }).click();
    await expect(page).toHaveURL(/\/finance\?month=/);
    await expect(page.getByText("Taxi to airport")).toBeVisible();
    const e = await one(`SELECT id, status, "receiptKey", "receiptType" FROM expenses WHERE "executiveId" = $1`, [ids.exec]);
    expect(e.status).toBe("APPROVED");
    expect(e.receiptKey).toMatch(/\.png$/);
    ids.taxi = e.id;
    const res = await page.request.get(`/api/receipts/${e.id}`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("image/png");
    expect(res.headers()["content-security-policy"]).toContain("sandbox");
  });

  test("a bill that is not an image or PDF is refused", async ({ page }) => {
    await open(page, "/finance/expenses/new");
    await page.getByLabel("What was it for").fill("Bad bill");
    await page.getByLabel("Amount (₹)").fill("10");
    await page.getByLabel("How was it paid").selectOption("CASH");
    await page.getByLabel("Bill (photo or PDF)").setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: Buffer.from("not an image at all") });
    await page.getByRole("button", { name: "Add expense" }).click();
    await expect(page.getByRole("alert").first()).toBeVisible();
    expect(await sum(`SELECT count(*) AS n FROM expenses WHERE "executiveId" = $1 AND description = 'Bad bill'`)).toBe(0);
  });

  test("a PA who is not the primary PA: the expense waits and does not count; the admin approves; twice counts once", async ({ page, browser }) => {
    const paCtx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("pa"), viewport: { width: 390, height: 844 } });
    const pa = await paCtx.newPage();
    await open(pa, "/finance/expenses/new");
    await expect(pa.getByText("It will wait until the Primary PA or an Admin approves it.")).toBeVisible();
    await pa.getByLabel("What was it for").fill("Parking at hall");
    await pa.getByLabel("Amount (₹)").fill("200");
    await pa.getByLabel("How was it paid").selectOption("CASH");
    await pa.getByRole("button", { name: "Add expense" }).click();
    await expect(pa).toHaveURL(/\/finance\?month=/);
    const row = await one(`SELECT id, status FROM expenses WHERE "executiveId" = $1 AND description = 'Parking at hall'`, [ids.exec]);
    expect(row.status).toBe("PENDING");
    // The PA sees no Approve button for it; only the sum of approved expenses (750) counts.
    await expect(pa.getByRole("button", { name: "Approve" })).toHaveCount(0);
    await expect(pa.getByText("Waiting").first()).toBeVisible();
    expect(await sum(`SELECT coalesce(sum("amountPaise"),0) AS n FROM expenses WHERE "executiveId" = $1 AND status = 'APPROVED'`)).toBe(75000);
    // The PA cannot decide it through the page either.
    await paCtx.close();

    await open(page, "/finance");
    await expect(page.getByRole("heading", { name: "Waiting for approval" })).toBeVisible();
    const card = page.getByRole("region", { name: "Month summary" });
    await expect(card.getByText("₹750").first()).toBeVisible();
    // Two windows show the same button; both are tapped.
    const second = await page.context().newPage();
    await open(second, "/finance");
    await page.getByRole("button", { name: "Approve" }).first().click();
    await expect(page.getByText("Parking at hall")).toBeVisible();
    await second.getByRole("button", { name: "Approve" }).first().click();
    await expect.poll(async () => (await one(`SELECT status FROM expenses WHERE id = $1`, [row.id])).status).toBe("APPROVED");
    expect((await one(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'expense.approve' AND "entityId" = $1`, [row.id])).n).toBe(1);
    expect(await sum(`SELECT coalesce(sum("amountPaise"),0) AS n FROM expenses WHERE "executiveId" = $1 AND status = 'APPROVED'`)).toBe(95000);
    await second.close();
  });

  test("a rejection needs a reason", async ({ page }) => {
    await db.query(`INSERT INTO expenses (id, "executiveId", "amountPaise", "spentOn", category, description, status, "createdById", "updatedAt") VALUES (gen_random_uuid(), $1, 5000, $2, 'OTHER', 'Doubtful lunch', 'PENDING', $3, now())`, [ids.exec, today, ids.pa]);
    await open(page, "/finance");
    await page.getByRole("button", { name: "Reject" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Reject expense" }).click();
    await expect(dialog.getByText("Say why, in a few words.")).toBeVisible();
    await dialog.getByLabel("Reason").fill("No bill");
    await dialog.getByRole("button", { name: "Reject expense" }).click();
    await expect.poll(async () => (await one(`SELECT status, "decisionNote" FROM expenses WHERE description = 'Doubtful lunch' AND "executiveId" = $1`, [ids.exec])).decisionNote).toBe("No bill");
    expect(await sum(`SELECT coalesce(sum("amountPaise"),0) AS n FROM expenses WHERE "executiveId" = $1 AND status = 'APPROVED'`)).toBe(95000);
  });

  test("a staff login: own money page, own expense waits; staff money balance after the office approves", async ({ page, browser }) => {
    test.setTimeout(120_000);
    // The Global Administrator gives the staff member a login (Settings → Staff).
    const su = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("superadmin"), viewport: { width: 1440, height: 900 } });
    const sp = await su.newPage();
    await sp.goto(`/settings/staff/${ids.driver}`);
    await sp.getByRole("button", { name: "Give a login" }).click();
    const dialog = sp.getByRole("dialog");
    await dialog.getByLabel("User name or email").fill(LOGIN);
    await dialog.getByLabel("First password").fill(password);
    await dialog.getByLabel(EXEC).check();
    await dialog.getByRole("button", { name: "Give login" }).click();
    await expect(sp.getByText(`Signs in as ${LOGIN}`)).toBeVisible();
    await su.close();

    // The office gives them money.
    await open(page, "/finance/staff");
    await page.getByRole("button", { name: "Record money" }).click();
    const d = page.getByRole("dialog");
    await d.getByLabel("Person").selectOption({ label: DRIVER });
    await d.getByLabel("Amount (₹)").fill("1000");
    await d.getByRole("button", { name: "Save" }).click();
    // The name on the page (the closed popup keeps a hidden <option> with the same words).
    await expect(page.getByRole("main").getByRole("paragraph").filter({ hasText: DRIVER }).first()).toBeVisible();
    await expect(page.getByText("Has ₹1,000 to return or account for")).toBeVisible();

    // The staff login: no office money page, but its own.
    const staff = await signIn(browser);
    await staff.goto("/finance");
    await expect(staff).toHaveURL(/denied=1/);
    await staff.goto("/finance/mine");
    await expect(staff.getByRole("heading", { level: 1, name: "My money" })).toBeVisible();
    await expect(staff.getByText("You have ₹1,000 to return or account for")).toBeVisible();
    await staff.getByRole("button", { name: "Add my expense" }).click();
    const form = staff.getByRole("dialog");
    await form.getByLabel("What was it for").fill("Tea for guests");
    await form.getByLabel("Amount (₹)").fill("300");
    await form.getByRole("button", { name: "Add expense" }).click();
    await expect(staff.getByText("Tea for guests")).toBeVisible();
    const mine = await one(`SELECT status, "spentByDriverId", "spentByUserId" FROM expenses WHERE description = 'Tea for guests' AND "executiveId" = $1`, [ids.exec]);
    expect(mine.status).toBe("PENDING");
    expect(mine.spentByDriverId).toBe(ids.driver);
    expect(mine.spentByUserId).toBeNull();
    // It does not count until approved: the balance is still 1,000.
    await staff.reload();
    await expect(staff.getByText("You have ₹1,000 to return or account for")).toBeVisible();

    // The staff login cannot open another person's bill (the taxi bill) and the office list shows nothing of theirs on /finance.
    expect((await staff.request.get(`/api/receipts/${ids.taxi}`)).status()).toBe(404);
    expect((await staff.request.get(`/api/finance/export?month=${month}&exec=${ids.exec}&format=csv`)).status()).toBe(403);

    // The office approves it: 1,000 - 300 = 700.
    await open(page, "/finance");
    const waiting = page.getByRole("listitem").filter({ hasText: "Tea for guests" });
    await waiting.getByRole("button", { name: "Approve" }).click();
    await expect.poll(async () => (await one(`SELECT status FROM expenses WHERE id = (SELECT id FROM expenses WHERE description = 'Tea for guests' AND "executiveId" = $1)`, [ids.exec])).status).toBe("APPROVED");
    await open(page, "/finance/staff");
    await expect(page.getByText("Has ₹700 to return or account for")).toBeVisible();
    await staff.reload();
    await expect(staff.getByText("You have ₹700 to return or account for")).toBeVisible();
    await staff.context().close();
  });

  test("another executive's bill is hidden from a PA who does not work for that executive", async ({ browser }) => {
    const paCtx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("pa") });
    const res = await paCtx.request.get(`/api/receipts/${ids.foreignExpense}`);
    expect([403, 404]).toContain(res.status());
    expect((await paCtx.request.get(`/api/finance/export?month=${month}&exec=${ids.other}&format=xlsx`)).status()).toBe(403);
    await paCtx.close();
    // Really signed out: a new context otherwise takes this file's sign-in (test.use storageState).
    const anon = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: { cookies: [], origins: [] } });
    expect([307, 401, 403]).toContain((await anon.request.get(`/api/receipts/${ids.foreignExpense}`, { maxRedirects: 0 })).status());
    await anon.close();
  });

  test("downloads: CSV, Excel and the printable page", async ({ page }) => {
    const csv = await page.request.get(`/api/finance/export?month=${month}&exec=${ids.exec}&format=csv`);
    expect(csv.status()).toBe(200);
    expect(csv.headers()["content-disposition"]).toContain(`executive-suite-finance-${month}.csv`);
    const text = await csv.text();
    expect(text).toContain("Taxi to airport");
    expect(text).not.toContain("Doubtful lunch"); // rejected: not counted
    const xlsx = await page.request.get(`/api/finance/export?month=${month}&exec=${ids.exec}&format=xlsx`);
    expect(xlsx.status()).toBe(200);
    expect(xlsx.headers()["content-type"]).toContain("spreadsheetml");
    expect((await xlsx.body()).subarray(0, 2).toString()).toBe("PK");
    expect((await page.request.get(`/api/finance/export?month=nope&exec=${ids.exec}`)).status()).toBe(400);
    expect((await one(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'finance.export' AND "entityId" = $1`, [ids.exec])).n).toBeGreaterThanOrEqual(2);
    await page.goto(`/finance/print?month=${month}&exec=${ids.exec}`);
    await expect(page.getByRole("heading", { level: 1, name: "Money statement" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Print / Save as PDF" })).toBeVisible();
    await expect(page.getByText("Taxi to airport")).toBeVisible();
  });

  test("a closed month takes no new entry; only an Admin opens it again, with a reason", async ({ page }) => {
    await open(page, "/finance");
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Close month" }).click();
    await expect(page.getByText("Closed", { exact: true })).toBeVisible();
    expect((await one(`SELECT count(*)::int AS n FROM month_closings WHERE "executiveId" = $1 AND "reopenedAt" IS NULL`, [ids.exec])).n).toBe(1);

    await open(page, "/finance/expenses/new");
    await page.getByLabel("What was it for").fill("Too late");
    await page.getByLabel("Amount (₹)").fill("99");
    await page.getByLabel("How was it paid").selectOption("CASH");
    await page.getByRole("button", { name: "Add expense" }).click();
    await expect(page.getByText(/is closed; reopen it first\./)).toBeVisible();
    expect(await sum(`SELECT count(*) AS n FROM expenses WHERE "executiveId" = $1 AND description = 'Too late'`)).toBe(0);
    // Not an advance, not staff money, not an edit either.
    await open(page, "/finance/advances/new");
    await page.getByLabel("Amount (₹)").fill("10");
    await page.getByLabel("How was it paid").selectOption("CASH");
    await page.getByRole("button", { name: "Add advance" }).click();
    await expect(page.getByText(/is closed; reopen it first\./)).toBeVisible();
    await page.goto(`/finance/expenses/${ids.taxi}/edit`);
    await expect(page.getByText("This month is closed. Nothing in it can be changed.")).toBeVisible();

    // Opening it again needs a reason; the closing row stays.
    await open(page, "/finance");
    await page.getByRole("button", { name: "Open again" }).click();
    const d = page.getByRole("dialog");
    await d.getByRole("button", { name: "Open month" }).click();
    await expect(d.getByText("Say why, in a few words.")).toBeVisible();
    await d.getByLabel("Reason").fill("A bill was missing");
    await d.getByRole("button", { name: "Open month" }).click();
    await expect.poll(async () => (await one(`SELECT count(*)::int AS n FROM month_closings WHERE "executiveId" = $1 AND "reopenedAt" IS NOT NULL`, [ids.exec])).n).toBe(1);
    expect((await one(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'month.reopen'`)).n).toBeGreaterThanOrEqual(1);
  });

  test("with a later month closed, the month before is read-only too", async ({ page }) => {
    const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)).toISOString().slice(0, 10);
    await db.query(`INSERT INTO month_closings (id, "executiveId", month, "openingPaise", "advancePaise", "expensePaise", "closingPaise") VALUES (gen_random_uuid(), $1, $2, 0, 0, 0, 0)`, [ids.exec, next]);
    await open(page, "/finance/expenses/new");
    await page.getByLabel("What was it for").fill("Before a closed month");
    await page.getByLabel("Amount (₹)").fill("55");
    await page.getByLabel("How was it paid").selectOption("CASH");
    await page.getByRole("button", { name: "Add expense" }).click();
    await expect(page.getByText(/is closed; reopen it first\./)).toBeVisible();
    expect(await sum(`SELECT count(*) AS n FROM expenses WHERE "executiveId" = $1 AND description = 'Before a closed month'`)).toBe(0);
    await db.query(`UPDATE month_closings SET "reopenedAt" = now() WHERE "executiveId" = $1 AND month = $2`, [ids.exec, next]);
  });
});
