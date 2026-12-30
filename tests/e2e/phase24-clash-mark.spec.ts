import { expect, test, type Page } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage } from "./helpers";

// Two programmes that do not fit, added in spite of the warning (owner, 25 Dec 2026): a red "!" stands
// between them on the day; a tap says how late it may get and when to leave. And the sign-in screen.

const tag = Math.random().toString(36).slice(2, 8);
const name = (s: string) => `E2E T24 ${s} ${tag}`;
const DAY = "2031-05-06";
const at = (hm: string) => new Date(`${DAY}T${hm}:00+05:30`).toISOString();
const id = async (sql: string, p: unknown[]) => (await query<{ id: string }>(sql, p))[0].id;
const place = (n: string, lat: number, lng: number) => id(`INSERT INTO "places" ("id","name","latitude","longitude","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING "id"`, [name(n), lat, lng]);
const add = (n: string, from: string, to: string, placeId: string, kind = "official") =>
  id(`INSERT INTO "programmes" ("id","kind","title","startsAt","endsAt","placeId","updatedAt") VALUES (gen_random_uuid(), $1, $2, $3::timestamptz AT TIME ZONE 'UTC', $4::timestamptz AT TIME ZONE 'UTC', $5::uuid, now()) RETURNING "id"`, [kind, name(n), at(from), at(to), placeId]);

test.afterAll(async () => {
  await query(`DELETE FROM "programmes" WHERE "title" LIKE 'E2E T24 %'`);
  await query(`DELETE FROM "places" WHERE "name" LIKE 'E2E T24 %'`);
});

const mark = (page: Page) => page.locator(".clash-mark:visible");

test("a red mark only between two that do not fit; a tap says how late and when to leave", async ({ browser }) => {
  test.setTimeout(240_000);
  const near = await place("near", 9.0, 76.6);
  const far = await place("far", 9.25, 76.6);
  const a = await add("first", "10:00", "11:00", near);
  const b = await add("second", "11:30", "12:30", far);
  await add("evening", "18:00", "19:00", near);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/calendar/${DAY}`);
  await expect(mark(page)).toHaveCount(1);
  // It stands before the second one, and the other lines keep their "Leave at".
  await expect(page.locator(`.tl-way:has(.clash-mark) + a[href="/programmes/${b}"]`)).toBeVisible();
  await expect(page.locator(".tl-way:not(:has(.clash-mark))").filter({ hasText: "Leave at" }).first()).toBeVisible();
  await mark(page).click();
  const pop = page.getByRole("alertdialog", { name: "These two do not fit" });
  await expect(pop).toContainText(new RegExp(`You may be .+ late for ${name("second")}`));
  // Turned round (DECISIONS 99): so many minutes there would be enough; saying no shows what else to do.
  await expect(pop).toContainText(new RegExp(`leave ${name("first")} at 10:\\d\\d AM`));
  await expect(pop).toContainText("I counted 1 h");
  await pop.getByRole("button", { name: "No, more is needed" }).click();
  await expect(pop).toContainText(`${name("first")} is counted until 11:00 AM`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await pop.getByRole("button", { name: "OK", exact: true }).click();
  await expect(pop).toHaveCount(0);

  // The list under the month has it too; a private one keeps its name.
  await query(`UPDATE "programmes" SET "kind" = 'private' WHERE "id" = $1::uuid`, [a]);
  await page.goto(`/calendar?m=${DAY.slice(0, 7)}&d=${DAY}`);
  await expect(mark(page)).toHaveCount(1);
  await mark(page).click();
  await expect(pop).toBeVisible();
  await expect(pop).not.toContainText(name("first"));
  // No hours: they would tell when the private one is, and how far off.
  await expect(pop).toContainText("There is too little time between them.");
  await expect(pop).not.toContainText(/\d:\d\d/);
  await page.keyboard.press("Escape");

  // An invitation at the same time does not name the private one either.
  const asked = await add("asked", "10:15", "10:45", near);
  await query(`UPDATE "programmes" SET "invitation" = 'open' WHERE "id" = $1::uuid`, [asked]);
  await page.goto(`/programmes/${asked}`);
  await expect(page.locator(".prog-invite-clash:visible").first()).toContainText("Private programme");
  await expect(page.locator(".prog-invite:visible")).not.toContainText(name("first"));
  await query(`DELETE FROM "programmes" WHERE "id" = $1::uuid`, [asked]);

  // Moved to a time that fits: the mark goes by itself.
  await query(`UPDATE "programmes" SET "startsAt" = "startsAt" + interval '3 hours', "endsAt" = "endsAt" + interval '3 hours' WHERE "id" = $1::uuid`, [b]);
  await page.goto(`/calendar/${DAY}`);
  await expect(page.locator(`a[href="/programmes/${b}"]:visible`)).toBeVisible();
  await expect(mark(page)).toHaveCount(0);
  clean();
});

test("the sign-in screen: the picture is there without a script, the password can be looked at, a refusal is said", async ({ browser }) => {
  test.setTimeout(120_000);
  const bare = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 360, height: 800 } });
  const still = await bare.newPage();
  await still.goto("/login");
  await expect(still.locator(".ls svg")).toBeVisible();
  await bare.close();

  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const page = await ctx.newPage();
  await page.goto("/login");
  const field = page.getByLabel("Password");
  await field.fill("not-the-one");
  await page.getByRole("button", { name: "Show what is typed" }).click();
  await expect(field).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide what is typed" }).click();
  await expect(field).toHaveAttribute("type", "password");
  await page.getByLabel("Mail ID or user name").fill(login("two").username);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator(".form-answer[role=alert]")).toHaveText("Wrong mail ID or password.");
  for (const [w, h] of [[360, 560], [360, 800], [820, 1180], [1280, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${w}`).toBe(true);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(field).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().filter((x) => x.playState === "running").length)).toBe(0);
  await ctx.close();
});
