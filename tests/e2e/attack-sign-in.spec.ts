import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { query, signedInPage } from "./helpers";

// Sign-in hardening (security review 24 Dec 2026), against the local test server only:
//   1. wrong passwords lock a name from that address only; from many addresses the name still locks;
//   2. a removed session ends at once (no cookie cache);
//   5. wrong current passwords on the password change count like wrong sign-ins;
//   6. a breached password is refused when the Global Admin sets one or adds a login.
// The test server answers Have I Been Pwned itself (tests/e2e/fake-google.mjs): this password counts
// as breached there. Test logins are made here and switched off at the end; nothing is deleted.

const BREACHED = "E2E-breached-pass-0001";
const tag = randomBytes(3).toString("hex");
const net = 1 + Math.floor(Math.random() * 250);
const ip = (n: number) => `10.${net}.${Math.floor(n / 250)}.${(n % 250) + 1}`;
const made: string[] = [];

async function makeLogin(kind: string) {
  const username = `e2e_${kind}_${tag}`;
  const password = randomBytes(18).toString("base64url");
  const id = randomUUID();
  await query(`INSERT INTO "user" ("id","name","email","username","displayUsername","role","updatedAt") VALUES ($1,$2,$3,$4,$4,'office',now())`, [id, `E2E ${kind} ${tag}`, `${username}@office.invalid`, username]);
  await query(`INSERT INTO "account" ("id","accountId","providerId","userId","password","updatedAt") VALUES ($1,$2,'credential',$2,$3,now())`, [randomUUID(), id, await hashPassword(password)]);
  made.push(id);
  return { id, username, password };
}

/** A fresh browser that comes from `address` (the header Nginx sets). */
async function from(browser: Browser, address: string, baseURL: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { "x-real-ip": address, origin: baseURL } });
  return ctx.newPage();
}

/** One sign-in through the auth endpoint; the answer's status and code. The address's 5-a-minute limit is reset first. */
async function signIn(page: Page, username: string, password: string) {
  await query(`UPDATE "rateLimit" SET "count" = 0 WHERE "key" LIKE $1`, ["%/sign-in/username"]);
  const res = await page.request.post("/api/auth/sign-in/username", { data: { username, password } });
  const body = (await res.json().catch(() => ({}))) as { code?: string };
  return { status: res.status(), code: body.code ?? "" };
}

test.afterAll(async () => {
  if (made.length) await query(`UPDATE "user" SET "active" = false, "switchedOffAt" = now() WHERE "id" = ANY($1::text[])`, [made]);
});

test("5 wrong passwords lock the name from that address only; 30 from many addresses lock it everywhere", async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const l = await makeLogin("lock");
  const a = await from(browser, ip(1), baseURL!);
  for (let i = 0; i < 5; i++) expect((await signIn(a, l.username, "not-the-password-1")).status).toBe(401);
  // From the same address even the right password is refused now.
  expect((await signIn(a, l.username, l.password)).code).toBe("ACCOUNT_LOCKED");
  // The owner, from another address, still gets in.
  const b = await from(browser, ip(2), baseURL!);
  expect((await signIn(b, l.username, l.password)).status).toBe(200);

  // Guessing from many addresses, one try each: after 30 the name is locked for everybody.
  const m = await makeLogin("many");
  for (let i = 0; i < 30; i++) {
    const p = await from(browser, ip(10 + i), baseURL!);
    expect((await signIn(p, m.username, "not-the-password-2")).status).toBe(401);
    await p.context().close();
  }
  const c = await from(browser, ip(60), baseURL!);
  expect((await signIn(c, m.username, m.password)).code).toBe("ACCOUNT_LOCKED");
  expect((await query<{ n: number }>(`SELECT count(*)::int AS n FROM "audit_logs" WHERE "action" = 'login.locked' AND "entityId" = $1`, [m.id]))[0].n).toBe(1);
});

test("a removed session ends at once", async ({ browser, baseURL }) => {
  const l = await makeLogin("sess");
  const page = await from(browser, ip(70), baseURL!);
  expect((await signIn(page, l.username, l.password)).status).toBe(200);
  await page.goto("/more");
  expect(new URL(page.url()).pathname).toBe("/more");
  // As "sign out everywhere" or a switched-off login does: the session row goes.
  await query(`DELETE FROM "session" WHERE "userId" = $1`, [l.id]);
  await page.goto("/more");
  await expect(page).toHaveURL(/\/login/);
});

test("wrong current passwords on the password change count like wrong sign-ins", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const l = await makeLogin("pw");
  const page = await from(browser, ip(80), baseURL!);
  expect((await signIn(page, l.username, l.password)).status).toBe(200);
  await page.goto("/settings/password");
  const form = page.locator("form:visible");
  const answer = page.locator(".form-answer:visible");
  for (let i = 0; i < 5; i++) {
    await form.getByLabel("Current password").fill(`wrong-current-${i}`);
    await form.getByLabel("New password", { exact: true }).fill("a-new-password-123");
    await form.getByLabel("New password again").fill("a-new-password-123");
    await form.getByRole("button", { name: "Change password" }).click();
    await expect(answer).toHaveText("The current password is not right.");
    await expect(form.getByRole("button", { name: "Change password" })).toBeEnabled();
  }
  await form.getByLabel("Current password").fill(l.password);
  await form.getByLabel("New password", { exact: true }).fill("a-new-password-123");
  await form.getByLabel("New password again").fill("a-new-password-123");
  await form.getByRole("button", { name: "Change password" }).click();
  await expect(answer).toHaveText("Too many wrong passwords. Try again in 15 minutes.");
  // And the sign-in from this address is locked too.
  const again = await from(browser, ip(80), baseURL!);
  expect((await signIn(again, l.username, l.password)).code).toBe("ACCOUNT_LOCKED");
});

test("a breached password is refused when the Global Admin sets one or adds a login", async ({ browser }) => {
  test.setTimeout(120_000);
  const l = await makeLogin("br");
  const before = (await query<{ password: string }>(`SELECT "password" FROM "account" WHERE "userId" = $1`, [l.id]))[0].password;
  const ga = await signedInPage(browser, "ga");
  await ga.goto(`/settings/logins/${l.id}`);
  await ga.locator("summary:visible", { hasText: "New password" }).click();
  const form = ga.locator("form:visible").filter({ has: ga.getByRole("button", { name: "Set new password" }) });
  await form.getByLabel("New password").fill(BREACHED);
  await form.getByRole("button", { name: "Set new password" }).click();
  await expect(ga.locator(".form-answer:visible")).toHaveText("This password has appeared in a data breach. Choose a different one.");
  expect((await query<{ password: string }>(`SELECT "password" FROM "account" WHERE "userId" = $1`, [l.id]))[0].password).toBe(before);

  await ga.goto("/settings/people/new?kind=person");
  const add = ga.locator("form:visible").filter({ has: ga.getByRole("button", { name: "Add a person" }) });
  await add.getByLabel("Needs a login").check();
  await add.getByLabel("Name", { exact: true }).fill(`E2E br new ${tag}`);
  await add.getByLabel("Mail ID", { exact: true }).fill(`e2e_brn_${tag}@example.com`);
  await add.getByLabel("Password", { exact: true }).fill(BREACHED);
  await add.getByRole("button", { name: "Add a person" }).click();
  await expect(ga.locator(".form-answer:visible")).toHaveText("This password has appeared in a data breach. Choose a different one.");
  expect(await query(`SELECT 1 FROM "user" WHERE "username" = $1`, [`e2e_brn_${tag}@example.com`])).toHaveLength(0);
});
