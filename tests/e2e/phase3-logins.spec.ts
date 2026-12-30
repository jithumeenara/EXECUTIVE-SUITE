import { expect, test, type Browser, type Page } from "@playwright/test";
import { login, query, signedInPage } from "./helpers";

// Phase 3 (REBUILD.md section 17): one office role for every login and the Global Admin.
// Done when two office logins see the same, and an office login is refused the alert settings
// on the server, not only by a hidden link.
//
// Sign-in is limited to 5 tries a minute per address, so each login signs in once and the pages
// are shared by the tests below.

test.describe.configure({ mode: "serial" });

let ga: Page, one: Page, two: Page;

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  // The dev server compiles each page on its first visit.
  test.setTimeout(300_000);
  ga = await signedInPage(browser, "ga");
  one = await signedInPage(browser, "one");
  two = await signedInPage(browser, "two");
});

test("sign-in gives the same answer for a wrong password and an unknown name", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("User name", { exact: true }).fill(login("one").username);
  await page.getByLabel("Password").fill("not-the-password-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator(".form-answer[role=alert]")).toHaveText("Wrong user name or password.");
  await page.getByLabel("User name", { exact: true }).fill("nobody_here_e2e");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator(".form-answer[role=alert]")).toHaveText("Wrong user name or password.");
  await expect(page).toHaveURL(/\/login/);
});

test("a visitor is sent to the sign-in page", async ({ page }) => {
  for (const path of ["/", "/settings", "/settings/member", "/settings/alerts", "/settings/logins"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("an office login fills in the member and the term; the other office login sees the same", async () => {
  const name = `E2E Member ${Date.now()}`;
  await one.goto("/settings/member");
  await one.getByLabel("Name", { exact: true }).fill(name);
  await one.getByLabel("Post").selectOption("RS");
  await expect(one.getByLabel("State")).toBeVisible();
  await one.getByLabel("State").fill("Kerala");
  await one.getByLabel("Term from").fill("2026-04-03");
  // The end is suggested from the post: Rajya Sabha, 6 years minus one day.
  await expect(one.getByLabel("Term to")).toHaveValue("2032-04-02");
  await one.getByLabel("Post").selectOption("MLA");
  await expect(one.getByLabel("Term to")).toHaveValue("2031-04-02");
  await one.getByLabel("Constituency").fill("Kollam");
  // How messages address the member (DECISIONS 11): the example follows the choice.
  await one.getByLabel("How messages address them").selectOption("madam");
  await expect(one.getByText("“Madam, ready to leave?”")).toBeVisible();
  await expect(one.getByText(/5 years · .* left/)).toBeVisible();
  await one.getByRole("button", { name: "Save" }).click();
  await expect(one).toHaveURL(/\/settings\?tab=office$/);
  await expect(one.getByRole("link", { name: /Executive and term.*Member of Legislative Assembly · 03\/04\/2026 – 02\/04\/2031/ })).toBeVisible();
  // Never "MP" or "MLA" (owner, DECISIONS 12); the side bar names the house of the post.
  for (const path of ["/settings", "/more", "/setup"]) {
    await one.goto(path);
    await expect(one.locator("main")).toBeVisible();
    await expect(one.locator("body")).not.toContainText(/\bMP\b|\bMLA\b/);
  }
  await one.setViewportSize({ width: 1280, height: 800 });
  await expect(one.locator(".nav-brand").getByText("Member of Legislative Assembly")).toBeVisible();
  await one.setViewportSize({ width: 390, height: 844 });

  await two.goto("/settings/member");
  await expect(two.getByLabel("Name", { exact: true })).toHaveValue(name);
  await expect(two.getByLabel("Constituency")).toHaveValue("Kollam");
  await expect(two.getByLabel("How messages address them")).toHaveValue("madam");

  // The history keeps the name of the login that did it.
  await ga.goto("/settings/history");
  await expect(ga.locator(".history-row").filter({ hasText: "E2E Office One" }).first()).toContainText(/Member (filled in|changed)/);
});

test("a stale member form is refused, not saved over a newer change", async () => {
  await one.goto("/settings/member");
  await two.goto("/settings/member");
  await two.getByLabel("Designation").fill(`Minister ${Date.now()}`);
  await two.getByRole("button", { name: "Save" }).click();
  await expect(two).toHaveURL(/\/settings\?tab=office$/);
  await one.getByLabel("Designation").fill("Speaker");
  await one.getByRole("button", { name: "Save" }).click();
  await expect(one.locator(".form-answer[role=alert]")).toHaveText("Somebody changed this meanwhile. Look again and retry.");
});

test("two office logins see the same pages; only the Global Admin sees the Global Admin part", async () => {
  for (const path of ["/settings", "/more"]) {
    await one.goto(path);
    await two.goto(path);
    // Pages stream in: wait until both show their list.
    await expect(one.locator("main .list-box").first()).toBeVisible();
    await expect(two.locator("main .list-box").first()).toBeVisible();
    // The photo or first letters at the top right are each person's own.
    for (const p of [one, two]) await p.addStyleTag({ content: ".me-btn { display: none !important }" });
    const a = await one.locator("main").innerText();
    const b = await two.locator("main").innerText();
    expect(a).toEqual(b);
    expect(a).not.toContain("Global Admin");
  }
  await ga.goto("/settings?tab=admin");
  await expect(ga.getByRole("heading", { level: 1, name: "Global Admin only" })).toBeVisible();
  await expect(ga.getByRole("link", { name: /Who gets which alert/ })).toBeVisible();
});

test("an office login is refused the Global Admin pages", async () => {
  for (const path of ["/settings/alerts", "/settings/logins", "/settings/history", "/settings/system", "/settings/privacy"]) {
    const res = await two.goto(path);
    expect(res?.status(), path).toBe(404);
  }
  // The part of the settings that is only theirs is not opened by its address either.
  await two.goto("/settings?tab=admin");
  await expect(two.getByRole("link", { name: /People and vehicles/ })).toBeVisible();
  await expect(two.locator("body")).not.toContainText("Global Admin");
});

test("an office login is refused the alert switch on the server, even with the Global Admin's own request", async ({ playwright }) => {
  await ga.goto("/settings/alerts");
  const box = ga.getByRole("region", { name: "File not moving" });
  const driver = box.getByRole("button", { name: "Driver" });
  const start = (await driver.getAttribute("aria-pressed")) === "true";

  // The Global Admin's tap, recorded as it goes to the server.
  const sent = ga.waitForRequest((r) => r.method() === "POST" && Boolean(r.headers()["next-action"]));
  await driver.click();
  const req = await sent;
  await expect(driver).toHaveAttribute("aria-pressed", String(!start));
  // ...and put back, so the recorded request would change the switch again if it were let in.
  await driver.click();
  await expect(driver).toHaveAttribute("aria-pressed", String(start));
  const before = await query<{ driver: boolean }>(`SELECT "driver" FROM "alert_recipients" WHERE "alert" = 'fileStuck'`);
  expect(before[0].driver).toBe(start);

  const replay = { headers: { "next-action": req.headers()["next-action"], "content-type": req.headers()["content-type"], accept: "text/x-component" }, data: req.postDataBuffer()! };

  // An office login sends the very same request, to the page and to another page. Next.js runs an
  // action at its own page, so both meet the proxy first (404); the action's own refusal without the
  // proxy is tested in tests/unit/ga-actions.test.ts.
  const atPage = await two.request.post("/settings/alerts", replay);
  expect(atPage.status()).toBe(404);
  const elsewhere = await two.request.post("/settings", replay);
  expect(await elsewhere.text()).not.toContain('"ok":true');

  // Nobody signed in sends it.
  const anon = await playwright.request.newContext({ baseURL: process.env.E2E_BASE_URL });
  const asNobody = await anon.post("/settings", replay);
  expect(await asNobody.text()).not.toContain('"ok":true');
  await anon.dispose();

  const after = await query<{ driver: boolean }>(`SELECT "driver" FROM "alert_recipients" WHERE "alert" = 'fileStuck'`);
  expect(after[0].driver).toBe(start);

  // The Global Admin's own taps are in the history under their name.
  await ga.goto("/settings/history");
  await expect(ga.locator(".history-row").filter({ hasText: "fileStuck: driver" }).first()).toContainText("E2E Admin");
});

test("the Global Admin adds a login and switches it off; it can then no longer sign in", async ({ browser }) => {
  test.slow();
  const stamp = Date.now().toString(36);
  const username = `e2e_t${stamp}`;
  const password = `pw-${stamp}-Zq7!x`;
  // One form adds a person; the tick opens the login's fields (DECISIONS 36).
  await ga.goto("/settings/people/new?kind=person");
  await expect(ga.getByLabel("User name", { exact: true })).toHaveCount(0);
  await ga.getByLabel("Needs a login").check();
  await ga.getByLabel("Name", { exact: true }).fill(`E2E Temp ${stamp}`);
  await ga.getByLabel("User name", { exact: true }).fill(username);
  await ga.getByLabel("Password", { exact: true }).fill(password);
  await ga.getByRole("button", { name: "Add a person" }).click();
  await ga.waitForURL(/\/settings\/people$/);
  await ga.getByRole("link", { name: new RegExp(`E2E Temp ${stamp}`) }).click();
  // A link for an organiser that this login made stops with it.
  await query(`INSERT INTO "organiser_links" ("id","tokenHash","createdById","expiresAt") SELECT gen_random_uuid(), md5($1) || md5($1), "id", (now() AT TIME ZONE 'UTC') + interval '1 hour' FROM "user" WHERE "username" = $1`, [username]);
  await ga.getByRole("button", { name: "Switch off" }).click();
  await expect(ga.getByRole("button", { name: "Switch on" })).toBeVisible();
  expect((await query<{ endedAt: Date | null }>(`SELECT l."endedAt" FROM "organiser_links" l JOIN "user" u ON u."id" = l."createdById" WHERE u."username" = $1`, [username]))[0].endedAt).not.toBeNull();

  // Sign-in is limited to 5 tries a minute per address: wait for a new minute.
  await new Promise((r) => setTimeout(r, 61_000));
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("User name", { exact: true }).fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator(".form-answer[role=alert]")).toHaveText("This login is switched off. Ask the office.");
  await ctx.close();
});
