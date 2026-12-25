import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// The one-time link for an organiser (DECISIONS 20): made by the office, filled in without a login,
// arrives as an invitation to decide. And the attacks on the one public page beside sign-in.

const tag = Math.random().toString(36).slice(2, 8);
const name = (x: string) => `E2E Org ${tag} ${x}`;
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const LAT = 8.2 + Math.random() * 0.2;
const LNG = 73.2 + Math.random() * 0.2;

test.use({ actionTimeout: 20_000 });
test.afterAll(async () => {
  await row(`DELETE FROM "programmes" WHERE "title" LIKE $1`, [`E2E Org ${tag}%`]);
  await row(`UPDATE "organiser_links" SET "endedAt" = now() WHERE "endedAt" IS NULL AND "usedAt" IS NULL`);
});

async function makeLink(page: Page, whom: string, length = "20 minutes", kind = "Function") {
  await page.goto("/programmes?f=invitations");
  await page.getByRole("link", { name: /Link for the organiser/ }).click();
  // The office says what it is for; without that no link is made.
  await page.getByText(kind, { exact: true }).click();
  await page.getByText(length, { exact: true }).click();
  await page.getByLabel("For whom (if you like)").fill(name(whom));
  await page.getByRole("button", { name: "Make the link" }).dblclick();
  const url = await page.getByLabel("Address of the link").inputValue();
  expect(new URL(url).pathname).toMatch(/^\/add\/[A-Za-z0-9_-]{32}$/);
  return url;
}
async function fill(page: Page, title: string, day = "2027-11-30") {
  await page.locator("#title").fill(name(title));
  await page.locator("#date").fill(day);
  await page.locator("#start").fill("17:00");
  await page.locator("#reach").fill("17:20");
  await page.locator("#place").fill(name("ground"));
  await page.locator("#contactName").fill("Organiser <b>One</b>");
  await page.locator("#contactPhone").fill("98470 11223");
}
const send = (page: Page) => page.getByRole("button", { name: "Send", exact: true });
const came = (title: string) => row(`SELECT g.*, p."name" AS "placeName", p."latitude" FROM "programmes" g LEFT JOIN "places" p ON p."id" = g."placeId" WHERE g."title" = $1`, [name(title)]);

test("made, sent, filled in at the place without a login; it waits as an invitation; once only", async ({ browser }) => {
  test.setTimeout(400_000);
  const office = await signedInPage(browser, "one");
  const cleanOffice = noConsoleErrors(office);
  const url = await makeLink(office, "arts club", "20 minutes", "Wedding");
  // The double tap made one; the token itself is kept nowhere.
  const links = await row(`SELECT * FROM "organiser_links" WHERE "forWhom" = $1`, [name("arts club")]);
  expect(links).toHaveLength(1);
  const token = new URL(url).pathname.split("/")[2];
  expect(JSON.stringify(links)).not.toContain(token);
  expect(JSON.stringify(await row(`SELECT * FROM "audit_logs" WHERE "entityId" = $1`, [links[0].id]))).not.toContain(token);
  const wa = (await office.getByRole("link", { name: "Send by WhatsApp" }).getAttribute("href")) ?? "";
  expect(decodeURIComponent(wa)).toContain(url);

  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, permissions: ["geolocation"], geolocation: { latitude: LAT, longitude: LNG, accuracy: 8 } });
  const guest = await ctx.newPage();
  const clean = noConsoleErrors(guest);
  // Opening it (also by WhatsApp's own preview) does not use it up.
  await guest.request.get(url);
  await guest.goto(url);
  await expect(guest.getByRole("heading", { level: 1 })).toContainText("rogramme");
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(guest.getByText("Private", { exact: true })).toHaveCount(0);

  // The kind is the office's choice: shown, not asked. The number asked for is the contact person's.
  await expect(guest.locator(".add-kind")).toHaveText("Type: Wedding");
  await expect(guest.locator('input[name="kind"]')).toHaveCount(0);
  await expect(guest.getByLabel("Contact person for the programme")).toBeVisible();

  // Refusals: a time that is over, a phone that is none. What was typed stays.
  await fill(guest, "festival", "2026-01-31");
  await send(guest).click();
  await expect(guest.getByText("That time is over. Choose a coming one.")).toBeVisible();
  await guest.locator("#date").fill("2027-11-30");
  await guest.locator("#contactPhone").fill("no phone");
  await send(guest).click();
  await expect(guest.getByText("Check the phone number.")).toBeVisible();
  await expect(guest.locator("#title")).toHaveValue(name("festival"));
  await guest.locator("#contactPhone").fill("98470 11223");
  await guest.getByRole("button", { name: "Use where I am now" }).click();
  await expect(guest.getByText("Position added (within 8 m).", { exact: false })).toBeVisible();
  await send(guest).dblclick();
  await expect(guest.getByRole("heading", { name: "Sent. Thank you." })).toBeVisible();
  clean();

  const got = await came("festival");
  expect(got).toHaveLength(1);
  expect(got[0]).toMatchObject({ invitation: "open", status: "planned", kind: "wedding", createdById: null, placeName: name("ground"), contactName: "Organiser <b>One</b>" });
  expect(got[0].latitude).toBeCloseTo(LAT, 4);
  expect(String(got[0].contactPhoneSealed)).not.toContain("11223");
  expect(JSON.stringify(await row(`SELECT * FROM "audit_logs" WHERE "entityId" = $1`, [got[0].id]))).not.toMatch(/11223/);

  // Used up: for the same visitor and for anybody else.
  await guest.goto(url);
  await expect(guest.getByRole("heading", { name: "Sent. Thank you." })).toBeVisible();
  await expect(guest.locator("form.prog-form")).toHaveCount(0);

  // The office sees it as an invitation, not on the calendar, and accepts it.
  await office.goto("/calendar/2027-11-30");
  await expect(office.getByText(name("festival"))).toHaveCount(0);
  await office.goto("/programmes/link");
  await office.getByRole("link", { name: new RegExp(name("festival")) }).click();
  await expect(office.getByText("Organiser <b>One</b>").first()).toBeVisible();
  await office.goto("/programmes?f=invitations");
  const card = office.locator(".inv-card", { hasText: name("festival") });
  await card.getByRole("button", { name: /^(Accept|We will go|Yes)/ }).click();
  await expect.poll(async () => (await came("festival"))[0].invitation).toBe("accepted");
  cleanOffice();
});

test("over, ended, made up or tried too often: nothing gets in, and the page tells nothing", async ({ browser }) => {
  test.setTimeout(400_000);
  const office = await signedInPage(browser, "one");
  const guest = await (await browser.newContext()).newPage();

  // Filled in while it still worked, sent after its time.
  const late = await makeLink(office, "late", "15 minutes");
  await guest.goto(late);
  await fill(guest, "late one");
  await row(`UPDATE "organiser_links" SET "createdAt" = now() AT TIME ZONE 'UTC' - interval '20 minutes', "expiresAt" = now() AT TIME ZONE 'UTC' - interval '1 second' WHERE "forWhom" = $1`, [name("late")]);
  await send(guest).click();
  await expect(guest.getByText("This link does not work any more.", { exact: false }).first()).toBeVisible();
  expect(await came("late one")).toHaveLength(0);

  // Ended by the office.
  const ended = await makeLink(office, "ended", "1 day");
  await guest.goto(ended);
  await fill(guest, "ended one");
  await office.goto("/programmes/link");
  await office.locator(".list-row", { hasText: name("ended") }).getByRole("button", { name: "End" }).click();
  await office.getByRole("alertdialog", { name: "End this?" }).getByRole("button", { name: "OK" }).click();
  await expect(office.locator(".list-row", { hasText: name("ended") }).getByRole("button", { name: "End" })).toHaveCount(0);
  await send(guest).click();
  await expect(guest.getByText("This link does not work any more.", { exact: false }).first()).toBeVisible();
  expect(await came("ended one")).toHaveLength(0);

  // Made up, ended and over read the same, and no name of the office is there.
  const member = String((await row(`SELECT "name" FROM "member" WHERE "id" = 1`))[0]?.name ?? "no member");
  for (const u of [`/add/${randomBytes(24).toString("base64url")}`, "/add/x", `/add/${encodeURIComponent("'; DROP TABLE x --")}`, late, ended]) {
    await guest.goto(u);
    await expect(guest.getByRole("heading", { name: "This link does not work any more" })).toBeVisible();
    expect(await guest.content()).not.toContain(member);
  }

  // Tried too often: the 30 tries of a link are over, whoever sends.
  const often = await makeLink(office, "often");
  await row(`UPDATE "organiser_links" SET "tries" = 30 WHERE "forWhom" = $1`, [name("often")]);
  await guest.goto(often);
  await fill(guest, "often one");
  await send(guest).click();
  await expect(guest.getByText("This link does not work any more.", { exact: false }).first()).toBeVisible();
  expect(await came("often one")).toHaveLength(0);

  // Forged: a kind, a status, an owner. None of them is read.
  const forged = await makeLink(office, "forged");
  await guest.goto(forged);
  await fill(guest, "forged one");
  const add = (n: string, v: string) => guest.evaluate(([a, b]) => document.querySelector("form.prog-form")!.insertAdjacentHTML("beforeend", `<input type="hidden" name="${a}" value="${b}">`), [n, v]);
  await add("kind", "private");
  await add("invitation", "accepted");
  await add("status", "attended");
  await add("createdById", "x");
  await add("anyway", "1");
  await send(guest).click();
  await expect(guest.getByRole("heading", { name: "Sent. Thank you." })).toBeVisible();
  expect((await came("forged one"))[0]).toMatchObject({ invitation: "open", status: "planned", kind: "function", createdById: null });
  // The office cannot make a link for a private programme, or without a kind, not even by a forged form.
  for (const kind of ["private", ""]) {
    await office.goto("/programmes/link");
    await office.getByText("Function", { exact: true }).click();
    await office.getByLabel("For whom (if you like)").fill(name("no kind"));
    await office.locator('input[name="kind"]').evaluateAll((l, v) => l.forEach((x) => ((x as HTMLInputElement).value = v)), kind);
    await office.getByRole("button", { name: "Make the link" }).click();
    await expect(office.getByText("Choose the kind of programme first.")).toBeVisible();
  }
  expect(await row(`SELECT 1 FROM "organiser_links" WHERE "forWhom" = $1`, [name("no kind")])).toHaveLength(0);

  // The office's own page is not for visitors.
  await guest.goto("/programmes/link");
  await expect(guest).toHaveURL(/\/login/);
});

test("a position an organiser gave is never taken for the office's later programmes", async ({ browser }) => {
  test.setTimeout(300_000);
  const office = await signedInPage(browser, "one");
  const url = await makeLink(office, "wrong place");
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(url);
  await fill(guest, "wrong place");
  await guest.locator("#place").fill(`${name("market")} @ ${LAT.toFixed(6)}, ${LNG.toFixed(6)}`);
  await send(guest).click();
  await expect(guest.getByRole("heading", { name: "Sent. Thank you." })).toBeVisible();
  await row(`UPDATE "programmes" SET "invitation" = 'declined' WHERE "title" = $1`, [name("wrong place")]);

  const add = async (title: string, day: string, place: string, kind = "Official") => {
    await office.goto("/programmes/new");
    await office.getByText(kind, { exact: true }).click();
    await office.locator("#title").fill(name(title));
    await office.locator("#date").fill(day);
    await office.locator("#start").fill("10:00");
    await office.locator("#place").fill(place);
    await office.locator("form.form button.btn-pri").click();
    await expect.poll(async () => (await came(title)).length).toBe(1);
    return (await came(title))[0];
  };
  const wrong = (await came("wrong place"))[0];
  const byName = await add("by name", "2073-02-02", name("market"));
  expect(byName.placeId).not.toBe(wrong.placeId);
  expect(byName.latitude).toBeNull();
  expect((await add("by pin", "2073-02-03", `${LAT.toFixed(6)}, ${LNG.toFixed(6)}`)).placeId).not.toBe(wrong.placeId);
  expect((await add("private too", "2073-02-04", name("market"), "Private")).latitude).toBeNull();
  // The office's own place is taken again as before.
  expect((await add("again", "2073-02-05", name("MARKET"))).placeId).toBe(byName.placeId);
});
