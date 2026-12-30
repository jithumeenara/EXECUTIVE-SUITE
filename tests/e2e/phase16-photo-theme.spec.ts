import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { laterTwice, login, noConsoleErrors, query, signedInPage } from "./helpers";

// The owner's wishes of 25 Dec 2026 (DECISIONS 39, 40): a photo when somebody is added, shown in
// their own login; the photo at the top right opens the profiles and sign out; sign out and the
// theme in Settings.

const tag = Math.random().toString(36).slice(2, 8);
const one = async <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => (await query<T>(sql, p))[0];
const png = (r: number) => sharp({ create: { width: 80, height: 80, channels: 3, background: { r, g: 40, b: 90 } } }).png().toBuffer();
const menu = async (page: Page) => {
  await page.locator(".me-btn:visible").click();
  const sheet = page.locator("dialog[open]");
  await expect(sheet).toBeVisible();
  return sheet;
};

test("a photo added with the person is shown in their login; the menu at the top right signs out", async ({ browser }) => {
  test.setTimeout(240_000);
  const ga = await signedInPage(browser, "ga");
  const clean = noConsoleErrors(ga);
  const name = `Photo ${tag}`;
  const username = `e2e_p${tag}@example.com`;
  const password = `pw-${tag}-Zq7!xx`;
  await ga.goto("/settings/people/new?kind=person");
  await ga.getByLabel("Name", { exact: true }).fill(name);
  await ga.locator("#file").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("%PDF-1.4 not a photo") });
  await ga.getByLabel("Needs a login").check();
  await ga.getByLabel("Mail ID", { exact: true }).fill(username);
  await ga.getByLabel("Password", { exact: true }).fill(password);
  await ga.getByRole("button", { name: "Add a person" }).click();
  // What the bytes say counts, not the name: nothing is added.
  await expect(ga.locator(".form-answer[role=alert]:visible")).toBeVisible();
  expect(await one(`SELECT 1 FROM "people" WHERE "name" = $1`, [name])).toBeUndefined();
  await ga.locator("#file").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: await png(200) });
  await ga.getByRole("button", { name: "Add a person" }).dblclick();
  await ga.waitForURL(/\/settings\/people$/);
  const row = ga.getByRole("link", { name: new RegExp(name) });
  await expect(row.locator("img.row-face")).toBeVisible();
  const p = (await one<{ id: string; k: string | null; u: string | null; uid: string }>(`SELECT p."id", p."photoKey" AS k, u."photoKey" AS u, u."id" AS uid FROM "people" p JOIN "user" u ON u."id" = p."userId" WHERE p."name" = $1`, [name]))!;
  expect(p.k).toBeNull();
  expect(p.u).toBeTruthy();

  // The development server builds the first page when it is first opened: not part of what is checked below.
  await ga.goto("/");
  await expect(ga.locator(".me-btn:visible")).toBeVisible({ timeout: 60_000 });
  // Their own login: the photo at the top right, the menu, sign out.
  const own = await (await browser.newContext()).newPage();
  expect((await own.request.get(`/api/person-photo/${p.id}`)).status()).toBe(401);
  await own.goto("/login");
  await own.getByLabel("Mail ID or user name").fill(username);
  await own.getByLabel("Password").fill(password);
  await own.getByRole("button", { name: "Sign in" }).click();
  await own.waitForURL((u) => !u.pathname.startsWith("/login"));
  // A password that was given: the first sign-in asks two things, and both may wait.
  await laterTwice(own);
  await expect(own.locator(".me-btn:visible img")).toBeVisible();
  expect(await own.locator(".me-btn:visible img").evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  let sheet = await menu(own);
  await sheet.getByRole("link", { name: "My profile" }).click();
  await own.waitForURL(/\/profile\/me$/);
  await expect(own.locator("img.profile-photo:visible")).toBeVisible();
  sheet = await menu(own);
  await expect(sheet.getByRole("link", { name: /^(MP|MLA)$/ })).toBeVisible();
  await sheet.getByRole("button", { name: "Sign out" }).click();
  await own.waitForURL(/\/login/);
  await own.goto("/settings");
  await expect(own).toHaveURL(/\/login/);

  // An office login: no photo box for somebody with a login, and a sent one is refused.
  const office = await signedInPage(browser, "one");
  await office.goto(`/settings/people/${p.id}`);
  await expect(office.locator("img.person-face")).toBeVisible();
  await expect(office.locator("#file")).toHaveCount(0);
  const plain = String((await one(`INSERT INTO "people" ("id","name","updatedAt") VALUES (uuidv7(), $1, now()) RETURNING "id"`, [`Plain photo ${tag}`]))!.id);
  await office.goto(`/settings/people/${plain}`);
  await office.locator("#file").setInputFiles({ name: "y.png", mimeType: "image/png", buffer: await png(20) });
  await office.route(`**/settings/people/${plain}`, async (route) => {
    const body = route.request().postDataBuffer();
    if (!body) return route.continue();
    let text = body.toString("latin1").replaceAll(plain, p.id);
    text = text.replaceAll(`Plain photo ${tag}`, name);
    return route.continue({ postData: Buffer.from(text, "latin1") });
  });
  await office.getByRole("button", { name: "Save", exact: true }).click();
  await expect(office.locator(".form-answer[role=alert]:visible")).toBeVisible();
  await office.unroute(`**/settings/people/${plain}`);
  expect((await one(`SELECT "photoKey" AS k FROM "user" WHERE "id" = $1`, [p.uid]))!.k).toBe(p.u);
  // Somebody without a login: the office adds the photo.
  await office.getByRole("button", { name: "Save", exact: true }).click();
  await expect(office.locator("img.person-face")).toBeVisible();
  expect((await office.request.get(`/api/person-photo/${plain}`)).status()).toBe(200);

  // Only the login deleted: the person keeps the photo. The person deleted: it is gone.
  await ga.goto(`/settings/people/${p.id}`);
  await ga.getByRole("button", { name: "Delete the login" }).click();
  await ga.getByRole("button", { name: "Yes, delete" }).filter({ visible: true }).click();
  await expect(ga.locator("summary", { hasText: "Add a login" })).toBeVisible();
  expect((await one(`SELECT "photoKey" AS k FROM "people" WHERE "id" = $1::uuid`, [p.id]))!.k).toBe(p.u);
  await ga.getByRole("button", { name: "Delete this person" }).click();
  await ga.getByRole("button", { name: "Yes, delete" }).filter({ visible: true }).click();
  await ga.waitForURL(/\/settings\/people$/);
  expect((await one(`SELECT "photoKey" AS k FROM "people" WHERE "id" = $1::uuid`, [p.id]))!.k).toBeNull();
  expect((await office.request.get(`/api/person-photo/${p.id}`)).status()).toBe(404);
  clean();
});

test("Settings: the theme for this browser, and sign out", async ({ browser }) => {
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/settings");
  const theme = page.getByRole("group", { name: "Theme" }).filter({ visible: true });
  const back = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await expect(theme.getByRole("button", { name: "System" })).toHaveAttribute("aria-pressed", "true");
  const light = await back();
  await theme.getByRole("button", { name: "Dark" }).click();
  await expect.poll(back).not.toBe(light);
  // Kept after a reload and on other pages.
  await page.reload();
  await expect(theme.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
  await theme.getByRole("button", { name: "Light" }).click();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(back).toBe(light);
  await theme.getByRole("button", { name: "System" }).click();
  await expect.poll(back).not.toBe(light);
  await expect(page.getByRole("button", { name: "Sign out", exact: true }).filter({ visible: true })).toHaveCount(1);
  clean();
});

// Three days later it would be a programme of "today" for other tests.
test.afterAll(() => query(`DELETE FROM "programmes" WHERE "title" ~ '^(E2E )?Trace [a-z0-9]{1,8}$'`));

test("another login finds no trace of the Global Admin", async ({ browser }) => {
  test.setTimeout(300_000);
  const boss = (await one<{ id: string; name: string; username: string }>(`SELECT "id", "name", "username" FROM "user" WHERE "username" = $1`, [login("ga").username]))!;
  // What they did: a programme, a work's stage and a link for an organiser.
  const programme = String((await one(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","updatedAt") VALUES (uuidv7(), $1, now() + interval '3 days', now() + interval '3 days 1 hour', now()) RETURNING "id"`, [`E2E Trace ${tag}`]))!.id);
  await query(`INSERT INTO "audit_logs" ("id","actorKind","actorId","actorName","channel","action","entityType","entityId","summary") VALUES (uuidv7(), 'user', $1, $2, 'app', 'programme.update', 'programme', $3, 'x')`, [boss.id, boss.name, programme]);
  const work = await one<{ id: string }>(`UPDATE "work_moves" SET "byId" = $1, "byName" = $2 WHERE "id" = (SELECT m."id" FROM "work_moves" m JOIN "works" w ON w."id" = m."workId" WHERE w."removedAt" IS NULL LIMIT 1) RETURNING "workId" AS id`, [boss.id, boss.name]);
  const withLogin = await one<{ id: string }>(`SELECT p."id" FROM "people" p WHERE p."userId" IS NOT NULL AND p."deletedAt" IS NULL LIMIT 1`);
  const pages = ["/", "/calendar", "/programmes", `/programmes/${programme}`, "/programmes/link", "/fund", ...(work ? [`/fund/work/${work.id}`] : []), "/reports", "/todo", "/more", "/profile", "/profile/me", "/settings", "/settings?tab=admin", "/settings?tab=mine", "/settings/people", "/settings/people/new?kind=person", ...(withLogin ? [`/settings/people/${withLogin.id}`] : []), "/settings/telegram", "/settings/security", "/settings/history", "/settings/system", "/settings/logins"];
  for (const lang of ["en", "ml"]) {
    const page = await signedInPage(browser, "one");
    await page.context().addCookies([{ name: "es-lang", value: lang, url: process.env.E2E_BASE_URL ?? "http://localhost:3200" }]);
    for (const path of pages) {
      const html = await (await page.request.get(path)).text();
      for (const trace of [/global admin/i, /superadmin/, /ഗ്ലോബൽ/, new RegExp(boss.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))]) expect(html.match(trace)?.[0], `${lang} ${path}`).toBeUndefined();
    }
    const visitor = await browser.newContext();
    expect((await (await visitor.request.get("/login")).text()).match(/global admin|superadmin|ഗ്ലോബൽ/i)).toBeNull();
    await visitor.close();
  }
  const page = await signedInPage(browser, "one");
  await page.goto(`/programmes/${programme}`);
  await expect(page.locator(".prog-history:visible")).toContainText("The office changed this");
  const ga = await signedInPage(browser, "ga");
  await ga.goto(`/programmes/${programme}`);
  await expect(ga.locator(".prog-history:visible")).toContainText(`${boss.name} changed this`);
});
