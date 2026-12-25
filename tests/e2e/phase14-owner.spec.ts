import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// The owner's wishes of 25 Dec 2026 (DECISIONS 28-30): home, office and the stay for the night, the
// refusals of the programme form as a message over the page, and a file box one can see.

const tag = Math.random().toString(36).slice(2, 8);
const ist = (offsetDays: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offsetDays * 86_400_000));
const PAGE = /\/programmes\/[0-9a-f-]{36}$/;
const popup = (page: Page) => page.locator(".popup[open]");
const row = (page: Page, title: string) => page.locator(".stay-row:visible").filter({ hasText: title });

/** A day within the reach of a stay, with free days around it. */
async function freeDays(count: number): Promise<number> {
  for (let i = 0; i < 80; i++) {
    const n = 60 + Math.floor(Math.random() * 300);
    const taken = await query(
      `SELECT 1 FROM "programmes" WHERE "startsAt" < $2::timestamptz AT TIME ZONE 'UTC' AND "endsAt" > $1::timestamptz AT TIME ZONE 'UTC' UNION ALL SELECT 1 FROM "night_stays" WHERE "night" BETWEEN $3::date AND $4::date LIMIT 1`,
      [`${ist(n - 1)}T00:00:00+05:30`, `${ist(n + count)}T00:00:00+05:30`, ist(n - 1), ist(n + count)],
    );
    if (!taken.length) return n;
  }
  throw new Error("no free days");
}

async function add(page: Page, title: string, day: string, start: string, place = "") {
  await page.goto("/programmes/new");
  await page.getByLabel("Name of the programme").fill(title);
  await page.getByLabel("Date").fill(day);
  await page.getByLabel("Official start").fill(start);
  if (place) await page.getByLabel("Place").fill(place);
  await page.getByRole("button", { name: "Add", exact: true }).click();
}

// The other tests know no home: what was there before is put back.
let before: { homePlaceId: string | null; officePlaceId: string | null; dayStart: string }[] = [];
test.beforeAll(async () => {
  before = await query(`SELECT "homePlaceId", "officePlaceId", "dayStart" FROM "member" WHERE "id" = 1`);
});
test.afterAll(async () => {
  if (before[0]) await query(`UPDATE "member" SET "homePlaceId" = $1::uuid, "officePlaceId" = $2::uuid, "dayStart" = $3 WHERE "id" = 1`, [before[0].homePlaceId, before[0].officePlaceId, before[0].dayStart]);
});

test("home and office, a stay on a programme: the next days start there with the km", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const off = await freeDays(5);
  const home = `E2E Home ${tag} @ 8.8932, 76.6141`;

  // Settings: home and office.
  await page.goto("/settings");
  await page.getByRole("link", { name: /Home and office/ }).filter({ visible: true }).click();
  await page.waitForURL(/\/settings\/bases$/);
  await page.locator("#home:visible").fill(home);
  await page.locator("#office:visible").fill(`E2E Office ${tag}`);
  await page.getByRole("button", { name: "Save", exact: true }).filter({ visible: true }).dblclick();
  await expect(page.getByText("On the map.").filter({ visible: true })).toHaveCount(1);
  await expect(page.getByText("Not on the map yet").filter({ visible: true })).toHaveCount(1);
  expect(await query(`SELECT 1 FROM "places" WHERE "name" LIKE $1`, [`E2E Home ${tag}%`])).toHaveLength(1);
  // The history never says where the home is.
  const said = await query<{ a: string }>(`SELECT row_to_json(l)::text a FROM "audit_logs" l WHERE "action" = 'member.bases' ORDER BY "id" DESC LIMIT 1`);
  expect(said).toHaveLength(1);
  expect(said[0].a).not.toContain(tag);
  expect(said[0].a).not.toContain("8.8932");

  // The first programme of a day is worked out from home.
  const first = `E2E Stay one ${tag}`;
  await add(page, first, ist(off), "10:00", `E2E Hall ${tag} @ 9.9312, 76.2673`);
  await page.waitForURL(PAGE);
  // The line on Details opens the travel.
  await expect(page.locator(".inf-go")).toContainText(/Leave at .*From home · \d+ km/);
  await page.locator(".inf-go").click();
  await expect(page.getByRole("tab", { name: "Travel" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".trip-sub")).toContainText("From home");
  const url = `${page.url()}?tab=travel`;

  // A room booked there, for two nights.
  await row(page, "Stay for the night").getByRole("button").click();
  const sheet = page.locator(".sheet[open]");
  await sheet.getByText("Another place").click();
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet.locator(".form-answer.is-error")).toHaveText("Write the hotel or place.");
  await popup(page).getByRole("button", { name: "OK" }).click();
  await sheet.getByLabel("Hotel or place", { exact: true }).fill(`E2E Guest house ${tag} @ 10.0159, 76.3419`);
  await sheet.getByLabel("Booking note").fill("Room 12");
  await sheet.getByLabel("Last night there").fill(ist(off - 1));
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet.locator(".form-answer.is-error")).toContainText("Check the dates");
  await popup(page).getByRole("button", { name: "OK" }).click();
  await sheet.getByLabel("Last night there").fill(ist(off + 1));
  await sheet.getByRole("button", { name: "Save", exact: true }).dblclick();
  await expect(row(page, "Stay for the night")).toContainText(`E2E Guest house ${tag}`);
  await expect(row(page, "Stay for the night")).toContainText("Room 12");
  const nights = await query<{ n: string }>(`SELECT to_char("night",'YYYY-MM-DD') n FROM "night_stays" WHERE "night" BETWEEN $1::date AND $2::date ORDER BY 1`, [ist(off - 1), ist(off + 5)]);
  expect(nights.map((x) => x.n)).toEqual([ist(off), ist(off + 1)]);

  // Both days after start there, the third at home again.
  for (const [n, name] of [
    [1, `E2E Guest house ${tag}`],
    [2, `E2E Guest house ${tag}`],
    [3, "Home"],
  ] as const) {
    await page.goto(`/calendar/${ist(off + n)}`);
    await expect(row(page, "The day starts from")).toContainText(name);
  }
  await add(page, `E2E Stay two ${tag}`, ist(off + 1), "10:00", `E2E Library ${tag} @ 10.0889, 77.0595`);
  await page.waitForURL(PAGE);
  await expect(page.locator(".inf-go:visible")).toContainText(`From E2E Guest house ${tag}`);

  // The day's line says the way to each: the first from the stay, the second from the first.
  await add(page, `E2E Stay three ${tag}`, ist(off + 1), "16:00", `E2E School ${tag} @ 10.1632, 76.6413`);
  await page.waitForURL(PAGE);
  await page.goto(`/calendar/${ist(off + 1)}`);
  const ways = page.locator(".tl-way:visible");
  await expect(ways).toHaveCount(2);
  await expect(ways.nth(0)).toContainText(new RegExp(`From E2E Guest house ${tag}.*Leave at .*\\d+ km · about`));
  await expect(ways.nth(1)).toContainText(new RegExp(`From E2E Stay two ${tag}.*Leave at .*\\d+ km · about`));

  // The night before, for three nights: the room booked in between is not replaced unasked.
  await page.goto(`/calendar/${ist(off - 1)}`);
  await row(page, "Stay for the night").getByRole("button").click();
  await sheet.getByText("Office", { exact: true }).click();
  await sheet.getByLabel("Last night there").fill(ist(off + 1));
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(popup(page)).toContainText("Another stay is already set");
  await expect(popup(page).getByRole("listitem")).toHaveCount(2);
  await popup(page).getByRole("button", { name: "OK" }).click();
  expect(await query(`SELECT 1 FROM "night_stays" WHERE "night" = $1::date`, [ist(off - 1)])).toHaveLength(0);

  // A private programme at the home gets a place of its own; the one after it does not say how far or from what.
  await page.goto("/programmes/new");
  await page.getByText("Private", { exact: true }).click();
  await page.getByLabel("Name of the programme").fill(`E2E Secret ${tag}`);
  await page.getByLabel("Date").fill(ist(off + 4));
  await page.getByLabel("Official start").fill("09:00");
  await page.getByLabel("Place").fill(home);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.waitForURL(PAGE);
  expect(await query(`SELECT 1 FROM "programmes" p JOIN "member" m ON m."homePlaceId" = p."placeId" WHERE p."title" = $1`, [`E2E Secret ${tag}`])).toHaveLength(0);
  await add(page, `E2E After ${tag}`, ist(off + 4), "15:00", `E2E Hall ${tag} @ 9.9312, 76.2673`);
  await page.waitForURL(PAGE);
  await expect(page.locator(".inf-go:visible")).toContainText("From a private programme");
  await expect(page.locator(".inf-go:visible")).not.toContainText("km");
  expect(await page.evaluate(() => document.body.innerText)).not.toContain("E2E Secret");

  // Two people at once: the later one is told.
  const old = await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 390, height: 844 } });
  const late = await old.newPage();
  await late.goto(url);
  await row(late, "Stay for the night").getByRole("button").click();
  await page.goto(url);
  await row(page, "Stay for the night").getByRole("button").click();
  await sheet.getByText("Home", { exact: true }).click();
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row(page, "Stay for the night")).toContainText("Home");
  await late.locator(".sheet[open]").getByText("Office", { exact: true }).click();
  await late.locator(".sheet[open]").getByRole("button", { name: "Save", exact: true }).click();
  await expect(late.locator(".sheet[open] .form-answer.is-error")).toContainText("Somebody changed this");
  await old.close();

  // Another home: the old address does not stay behind (the private programme has its own row).
  await page.goto("/settings/bases");
  await page.locator("#home:visible").fill(`E2E New home ${tag} @ 8.9, 76.7`);
  await page.getByRole("button", { name: "Save", exact: true }).filter({ visible: true }).click();
  await expect.poll(async () => (await query(`SELECT 1 FROM "places" l JOIN "member" m ON m."homePlaceId" = l."id" WHERE l."name" = $1`, [`E2E New home ${tag}`])).length).toBe(1);
  expect(await query(`SELECT 1 FROM "places" l WHERE l."name" = $1 AND NOT EXISTS (SELECT 1 FROM "programmes" p WHERE p."placeId" = l."id")`, [`E2E Home ${tag}`])).toHaveLength(0);
  await query(`DELETE FROM "night_stays" WHERE "night" BETWEEN $1::date AND $2::date`, [ist(off - 1), ist(off + 5)]);
  clean();
});

test("the programme form: a message over the page, and the file box", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const day = ist(await freeDays(1));
  const a = `E2E Popup one ${tag}`;
  const b = `E2E Popup two ${tag}`;

  // Left empty: every name at once; OK closes it and goes to the first field.
  await page.goto("/programmes/new");
  await page.getByLabel("Date").fill("");
  await page.getByLabel("Official start").fill("");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(popup(page)).toContainText("Name of the programme");
  await expect(popup(page)).toContainText("Date");
  await expect(popup(page)).toContainText("Official start");
  await expect(popup(page).getByRole("button")).toHaveCount(1);
  await popup(page).getByRole("button", { name: "OK" }).click();
  await expect(popup(page)).toHaveCount(0);
  await expect(page.getByLabel("Name of the programme")).toBeFocused();
  await expect(page.locator("form.prog-form > .form-answer.is-error")).toHaveCount(0);

  await add(page, a, day, "10:00");
  await page.waitForURL(PAGE);

  // A clash: OK goes back to the form with everything typed; again, and add anyway.
  await page.goto("/programmes/new");
  await page.getByLabel("Name of the programme").fill(b);
  await page.getByLabel("Date").fill(day);
  await page.getByLabel("Official start").fill("10:30");
  const file = page.getByLabel("Attachment", { exact: true });
  await file.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(page.locator(".fp [role=alert]")).toContainText("Use a photo");
  await file.setInputFiles({ name: "big.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(page.locator(".fp [role=alert]")).toContainText("too big");
  const jpg = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#c33" } }).jpeg().toBuffer();
  await file.setInputFiles({ name: "card.jpg", mimeType: "image/jpeg", buffer: jpg });
  await expect(page.locator(".fp-card")).toContainText("card.jpg");
  await expect(page.locator("img.fp-thumb")).toBeVisible();
  await page.getByRole("button", { name: "Remove the file" }).click();
  await expect(page.locator(".fp-card")).toHaveCount(0);
  await file.setInputFiles({ name: "card.jpg", mimeType: "image/jpeg", buffer: jpg });

  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(popup(page)).toContainText(a);
  await popup(page).getByRole("button", { name: "OK" }).click();
  await expect(popup(page)).toHaveCount(0);
  await expect(page.getByLabel("Name of the programme")).toHaveValue(b);
  await expect(page.locator(".fp-card")).toContainText("card.jpg");
  expect(await query(`SELECT 1 FROM "programmes" WHERE "title" = $1`, [b])).toHaveLength(0);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await popup(page).getByRole("button", { name: "Add anyway" }).dblclick();
  await page.waitForURL(PAGE);
  expect(await query(`SELECT 1 FROM "programmes" p JOIN "programme_files" f ON f."programmeId" = p."id" WHERE p."title" = $1`, [b])).toHaveLength(1);
  clean();
});

test("visitors cannot open the page or save a stay", async ({ browser, request }) => {
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/settings/bases");
  await visitor.waitForURL(/\/login/);
  const count = async () => (await query<{ n: string }>(`SELECT count(*) n FROM "night_stays"`))[0].n;
  const had = await count();
  const res = await request.post("/calendar", { headers: { "next-action": "00".repeat(20) }, multipart: { night: ist(30), kind: "office", until: ist(30), was: "" }, maxRedirects: 0 });
  expect(res.status()).not.toBe(200);
  expect(await count()).toBe(had);
});
