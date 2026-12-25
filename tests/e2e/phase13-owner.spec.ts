import { expect, test, type Page } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage } from "./helpers";

// The owner's wishes of 25 Dec 2026 (DECISIONS 23-25): the asked time in place of an end, the office
// decides what one amount of a fund is for, and a profile of one's own.

const tag = Math.random().toString(36).slice(2, 8);
const ist = (offsetDays: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offsetDays * 86_400_000));
const PAGE = /\/programmes\/[0-9a-f-]{36}$/;
const refusal = (page: Page) => page.locator(".form-answer.is-error:visible");

test("a programme: the official start and the time to be there, no end", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  let off = 0;
  for (let i = 0; i < 50 && !off; i++) {
    const n = 700 + Math.floor(Math.random() * 600);
    const taken = await query(`SELECT 1 FROM "programmes" WHERE "startsAt" < $2::timestamptz AT TIME ZONE 'UTC' AND "endsAt" > $1::timestamptz AT TIME ZONE 'UTC' LIMIT 1`, [`${ist(n)}T00:00:00+05:30`, `${ist(n + 1)}T00:00:00+05:30`]);
    if (!taken.length) off = n;
  }
  const day = ist(off);
  const title = `E2E Asked time ${tag}`;
  const fill = async (name: string, start: string, reach: string) => {
    await page.goto("/programmes/new");
    await page.getByLabel("Name of the programme").fill(name);
    await page.getByLabel("Date").fill(day);
    await page.getByLabel("Official start").fill(start);
    await page.getByLabel("Be there by").fill(reach);
  };

  // More than 6 hours away is a typing slip, and nothing typed is lost.
  await fill(title, "10:00", "20:30");
  await expect(page.locator("#end")).toHaveCount(0);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(refusal(page)).toHaveText("That is more than 6 hours from the start. Check the time.");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect(page.getByLabel("Official start")).toHaveValue("10:00 AM");
  await page.getByLabel("Be there by").fill("09:30");
  await page.getByRole("button", { name: "Add", exact: true }).dblclick();
  await page.waitForURL(PAGE, { timeout: 45_000 });
  const url = page.url();
  await expect(page.locator(".prog-reach:visible")).toContainText("Be there at 9:30 AM");
  const stored = await query<{ s: string; r: string; e: string }>(
    `SELECT to_char("startsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata','HH24:MI') s, to_char("reachAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata','HH24:MI') r, to_char("endsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata','HH24:MI') e FROM "programmes" WHERE "title" = $1`,
    [title],
  );
  expect(stored).toEqual([{ s: "10:00", r: "09:30", e: "11:00" }]);

  // The day and the list say it too.
  for (const at of [`/calendar/${day}`, `/programmes?q=${encodeURIComponent(title)}`]) {
    await page.goto(at);
    await expect(page.locator(".tl-item:visible").filter({ hasText: title })).toContainText("Be there at 9:30 AM");
  }

  // The asked time counts for a clash: 11:30 is free, but being there at 10:30 is not.
  await fill(`E2E Asked clash ${tag}`, "11:30", "10:30");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(refusal(page)).toContainText(title);

  // Emptied again: at the start.
  await page.goto(`${url}/edit`);
  await expect(page.getByLabel("Be there by")).toHaveValue("9:30 AM");
  await page.getByLabel("Be there by").fill("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL(url, { timeout: 45_000 });
  await expect(page.locator(".prog-reach:visible")).toHaveCount(0);
  expect(await query(`SELECT "reachAt" FROM "programmes" WHERE "title" = $1`, [title])).toEqual([{ reachAt: null }]);
  clean();
});

test("a fund: the office says what one amount is for", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const name = `E2E Span fund ${tag}`;
  const choice = (words: string) => page.locator(".kind-chip:visible").filter({ hasText: words });
  const saved = async () => {
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".form-answer.is-ok:visible")).toBeVisible();
  };
  const state = async (id: string) => ({
    fund: (await query(`SELECT "span", "spanFrom" IS NOT NULL AS counted, "termLimit"::text AS t FROM "funds" WHERE "id" = $1::uuid`, [id]))[0],
    amounts: (await query<{ a: string }>(`SELECT "amount"::text a FROM "fund_years" WHERE "fundId" = $1::uuid ORDER BY "fy"`, [id])).map((r) => r.a),
  });

  // Nothing is chosen beforehand.
  await page.goto("/settings/funds/new");
  await expect(page.locator("input[name=span]")).toHaveCount(4);
  await expect(page.locator("input[name=span]:checked")).toHaveCount(0);
  await page.getByLabel("Name of the fund").fill(name);
  await choice("Every 2 years").click();
  const amounts = page.getByLabel(/^Amount for /);
  expect(await amounts.count()).toBeLessThanOrEqual(4);
  await expect(page.getByLabel(/^Amount for \d{4}-\d{2} /).first()).toBeVisible();
  await amounts.nth(0).fill("50,00,000");
  await amounts.nth(1).fill("60,00,000");
  await expect(page.locator(".fs-worked")).toContainText("2 amounts together: ₹1,10,00,000");
  await page.getByRole("button", { name: "Save", exact: true }).dblclick();
  await page.waitForURL(/\/settings\/funds\/[0-9a-f-]{36}$/, { timeout: 45_000 });
  const id = page.url().split("/").pop()!;
  expect(await state(id)).toEqual({ fund: { span: 2, counted: true, t: null }, amounts: ["500000000", "600000000"] });

  // The fund page: two years together, not "this year".
  await page.goto(`/fund?fund=${id}`);
  const tabs = page.getByRole("navigation", { name: "Fund", exact: true }).filter({ visible: true });
  await expect(tabs.getByRole("link").first()).toHaveText(/^\d{4}-\d{2}$/);
  await page.screenshot({ path: `.playwright-cli/span-2.png` });

  // Changed to one amount for all of it: only that amount is asked and shown.
  await page.goto(`/settings/funds/${id}`);
  await expect(page.locator("input[name=span]:checked")).toHaveValue("2");
  await choice("One amount for the whole term").click();
  await expect(amounts).toHaveCount(0);
  await page.getByLabel("Total for the term (₹)").fill("5,00,00,000");
  await saved();
  expect((await state(id)).fund).toEqual({ span: 0, counted: false, t: "5000000000" });
  await page.goto(`/fund?fund=${id}`);
  await expect(page.getByText("₹5,00,00,000").filter({ visible: true }).first()).toBeVisible();
  await expect(tabs).toHaveCount(0);

  // A made-up length is refused by the server too.
  await page.goto(`/settings/funds/${id}`);
  let changed = false;
  await page.route(`**/settings/funds/${id}`, async (route) => {
    const body = route.request().postDataBuffer()?.toString("latin1");
    if (!body) return route.continue();
    const bad = body.replace(/(name="[^"]*span"\r\n\r\n)0/, (_, a: string) => `${a}7`);
    changed = bad !== body;
    return route.continue({ postData: Buffer.from(bad, "latin1") });
  });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => changed).toBe(true);
  await expect(refusal(page)).toHaveText("Choose what the amount is for.");
  expect((await state(id)).fund).toMatchObject({ span: 0 });
  // Out of use, so that later runs do not collect funds.
  await query(`UPDATE "funds" SET "active" = false WHERE "id" = $1::uuid`, [id]);
  clean();
});

test("the profile has two: the executive's and one's own", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const me = login("one").username;
  const other = login("two").username;
  const row = async (u: string) => (await query<{ id: string; name: string; photoKey: string | null }>(`SELECT "id", "name", "photoKey" FROM "user" WHERE "username" = $1`, [u]))[0];
  const [before, two] = [await row(me), await row(other)];

  await page.goto("/profile");
  await page.getByRole("link", { name: "My profile" }).click();
  await page.waitForURL(/\/profile\/me$/);
  await expect(page.getByRole("heading", { level: 2, name: before.name })).toBeVisible();
  await expect(page.getByText(`: ${me}`).filter({ visible: true })).toBeVisible();

  // The photo: a PDF is refused, a picture is kept on the own row only.
  const photo = page.locator(".profile-photo-btn:visible");
  await photo.click();
  const sheet = page.locator("dialog[open]");
  await sheet.locator("input[type=file]").setInputFiles({ name: "x.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") });
  await sheet.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(sheet.getByText("Use a photo (JPG or PNG).")).toBeVisible();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await sheet.locator("input[type=file]").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
  await sheet.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(sheet.getByText("Photo saved.")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(page.locator("img.profile-photo:visible")).toBeVisible();
  expect((await row(me)).photoKey).toBeTruthy();
  expect((await row(other)).photoKey).toBe(two.photoKey);

  // Served only to its own login: a visitor is refused, and an id in the address changes nothing.
  const visitor = await browser.newPage();
  expect((await visitor.request.get("/api/my-photo")).status()).toBe(401);
  await visitor.goto("/profile/me");
  await visitor.waitForURL(/\/login/);
  await visitor.close();
  const second = await signedInPage(browser, "two");
  const theirs = await second.request.get(`/api/my-photo?id=${before.id}&user=${before.id}`);
  expect(theirs.status()).toBe(two.photoKey ? 200 : 404);

  // The name: changed and put back; an id slipped into the form changes nobody else.
  const box = page.locator("#name:visible");
  const saveName = async (v: string) => {
    await box.fill(v);
    await page.getByRole("button", { name: "Save name" }).click();
    await expect(page.getByRole("heading", { level: 2, name: v, exact: true })).toBeVisible();
  };
  await page.locator("form:has(#name)").evaluate((f, id) => f.insertAdjacentHTML("beforeend", `<input type="hidden" name="id" value="${id}">`), two.id);
  await saveName(`${before.name} ${tag}`);
  expect((await row(me)).name).toBe(`${before.name} ${tag}`);
  expect((await row(other)).name).toBe(two.name);
  await saveName(before.name);
  expect((await row(me)).name).toBe(before.name);
  clean();
});
