import { expect, test, type Browser, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, demoLogin, envValue, freshIp, strongPassword, totp, waitForMail, openAddUser, openInvite } from "./helpers";

// Sign-in security, end to end: invitations, two-step verification (TOTP, the same codes
// Google / Microsoft Authenticator show), the organisation 2FA policy, administrator 2FA reset,
// account lockout and password reset by email (development outbox in .dev/mail).

const BASE = process.env.E2E_BASE_URL!;
const ORIGIN = { origin: BASE };

/** A signed-out browser with its own client address (keeps the per-address rate limit out of the way). */
async function freshBrowser(browser: Browser) {
  const ctx = await browser.newContext({ baseURL: BASE, extraHTTPHeaders: freshIp() });
  return { ctx, page: await ctx.newPage() };
}

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Global Administrator blocks a test account so test runs leave nothing usable behind. */
async function blockAccount(admin: Page, name: string) {
  await admin.goto("/settings/users");
  await admin.getByRole("link", { name: new RegExp(name) }).click();
  admin.once("dialog", (d) => d.accept());
  await admin.getByRole("button", { name: "Block account", exact: true }).click();
  await expect(admin.getByRole("button", { name: "Unblock account", exact: true })).toBeVisible();
  await admin.goto("/settings/users");
  await expect(admin.getByRole("link", { name: new RegExp(name) })).toContainText("Blocked");
}

/**
 * The 2FA policy written straight into System configuration, as the demo Global Administrator (so
 * the settings guard puts the old value back after the run). The page itself refuses, because
 * that account has no two-step verification (checked in the test).
 */
async function setPolicyInDb(policy: "staff" | "off") {
  const url = envValue("DATABASE_URL");
  const u = new URL(url);
  if (!["localhost", "127.0.0.1"].includes(u.hostname) || u.search !== "") throw new Error("setPolicyInDb runs only against a local database");
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    const { rows } = await db.query(`SELECT id FROM "user" WHERE email = $1`, [demoLogin("superadmin").email]);
    if (!rows[0]) throw new Error("The demo Global Administrator is missing: run npm run db:seed");
    await db.query(
      `INSERT INTO system_settings (key, value, secret, "updatedById", "updatedAt") VALUES ('security.require2fa', $1, false, $2, now() AT TIME ZONE 'UTC')
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedById" = EXCLUDED."updatedById", "updatedAt" = now() AT TIME ZONE 'UTC'`,
      [policy, rows[0].id],
    );
  } finally {
    await db.end();
  }
}

test.describe("Sign-in security", () => {
  test.use({ storageState: authFile("superadmin") });

  test("invitation, two-step verification, policy and administrator reset", async ({ page, browser }) => {
    test.setTimeout(240_000);
    const id = Date.now();
    const name = `E2E Security Admin ${id}`;
    const email = `e2e-mfa-${id}@test.local`;
    const password = strongPassword();

    // 1. The Global Administrator invites an Admin (Lead PA). (There is only one Global Administrator.)
    await page.goto("/settings/users");
    const invite = await openInvite(page);
    await invite.getByLabel("Full name").fill(name);
    await invite.getByLabel("Email").fill(email);
    await expect(invite.getByLabel("Role").locator("option", { hasText: "Global Administrator" })).toHaveCount(0);
    await invite.getByLabel("Role").selectOption({ label: "Admin (Lead PA)" });
    await invite.getByRole("button", { name: "Create invitation link" }).click();
    const link = (await page.getByTestId("invite-link").textContent())?.trim() ?? "";
    expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
    await expect(page.getByText(email)).toBeVisible(); // listed under "Waiting to accept"

    // 2. They accept in their own browser, choose a password and sign in.
    const invited = await freshBrowser(browser);
    const me = invited.page;
    await me.goto(link);
    await expect(me.getByText(email)).toBeVisible();
    await me.getByLabel("Choose a password").fill(password);
    await me.getByLabel("Repeat password").fill(password);
    await me.getByRole("button", { name: "Create my account" }).click();
    await expect(me).toHaveURL(/\/login\/welcome/);
    await signIn(me, email, password);
    await expect(me).not.toHaveURL(/\/login/);

    // The link works only once.
    const again = await freshBrowser(browser);
    await again.page.goto(link);
    await expect(again.page.getByText(/not valid|expired|already/i).first()).toBeVisible();
    await again.ctx.close();

    // 3. Turn on two-step verification with an authenticator code.
    await me.goto("/settings/security");
    await me.getByLabel("Confirm your password").fill(password);
    await me.getByRole("button", { name: "Set up" }).click();
    await expect(me.getByAltText("QR code for your authenticator app")).toBeVisible();
    const secret = (await me.getByText("Cannot scan?").locator("span").textContent())?.trim() ?? "";
    expect(secret).toMatch(/^[A-Z2-7]+=*$/);
    await me.getByLabel("Code", { exact: true }).fill("000000");
    await me.getByRole("button", { name: "Turn on" }).click();
    await expect(me.getByText("That code is not valid")).toBeVisible();
    await me.getByLabel("Code", { exact: true }).fill(totp(secret));
    await me.getByRole("button", { name: "Turn on" }).click();
    await expect(me.getByText("Two-step verification is on").first()).toBeVisible();
    await expect(me.getByRole("button", { name: "Download as text file" })).toBeVisible();
    await me.getByRole("button", { name: "I have saved them" }).click();

    // 4. Require two-step verification for administrators and PAs. The demo Global Administrator
    // has no two-step verification, so the page refuses; the test then sets the policy directly.
    await page.goto("/settings/system");
    const security = page.locator("section").filter({ has: page.getByRole("heading", { name: "Sign-in security" }) });
    await security.getByLabel("Require two-step verification for").selectOption({ label: "Administrators and PAs" });
    await security.getByRole("button", { name: "Save", exact: true }).click();
    await expect(security.getByText("Set it up for yourself first.")).toBeVisible();
    await setPolicyInDb("staff");
    try {
      // A PA without two-step verification cannot use the app until they set it up.
      const pa = await browser.newContext({ baseURL: BASE, storageState: authFile("pa") });
      const paPage = await pa.newPage();
      await paPage.goto("/programmes");
      await expect(paPage).toHaveURL(/\/setup-two-step/);
      await expect(paPage.getByRole("button", { name: "Set up" })).toBeVisible();
      await pa.close();

      // Covered users cannot turn it off, in the page or by calling the endpoint directly.
      await me.goto("/settings/security");
      await expect(me.getByText("cannot be turned off")).toBeVisible();
      const res = await me.request.post("/api/auth/two-factor/disable", { data: { password }, headers: ORIGIN });
      expect(res.status()).toBe(403);
      expect(await res.text()).toContain("required for your role");
    } finally {
      await setPolicyInDb("off");
    }
    await invited.ctx.close();

    // 5. Signing in now asks for a code; a wrong code is refused.
    const later = await freshBrowser(browser);
    await later.page.goto("/login");
    await signIn(later.page, email, password);
    await expect(later.page).toHaveURL(/\/login\/two-factor/);
    await later.page.getByLabel("Authentication code").fill("123456" === totp(secret) ? "654321" : "123456");
    await later.page.getByRole("button", { name: "Verify" }).click();
    await expect(later.page.getByText("That code is not valid")).toBeVisible();
    await later.page.getByLabel("Authentication code").fill(totp(secret));
    await later.page.getByRole("button", { name: "Verify" }).click();
    await expect(later.page).not.toHaveURL(/\/login/);
    await later.ctx.close();

    // 6. A Global Administrator can reset it (lost phone), then the account is blocked (test cleanup).
    await page.goto("/settings/users");
    await page.getByRole("link", { name: new RegExp(name) }).click();
    // The administrator must confirm with their own password (the delete form has one too).
    const reset2fa = page.locator("form").filter({ has: page.getByRole("button", { name: "Reset two-step verification" }) });
    await reset2fa.getByLabel("Your password (to confirm)").fill("not-my-password-at-all");
    await page.getByRole("button", { name: "Reset two-step verification" }).click();
    await expect(page.getByText("Your password is incorrect.").first()).toBeVisible();
    await reset2fa.getByLabel("Your password (to confirm)").fill(demoLogin("superadmin").password);
    await page.getByRole("button", { name: "Reset two-step verification" }).click();
    await expect(page.getByRole("button", { name: "Reset two-step verification" })).toBeHidden();
    await expect(page.getByText("Two-step verification", { exact: true }).locator("..")).toContainText("Off");
    await blockAccount(page, name);
  });

  test("five wrong passwords lock the account; a reset link unlocks it", async ({ page, browser, playwright }) => {
    test.setTimeout(180_000);
    const id = Date.now();
    const name = `E2E Lockout PA ${id}`;
    const email = `e2e-lock-${id}@test.local`;
    const first = strongPassword();
    const second = strongPassword();

    await page.goto("/settings/users");
    const create = await openAddUser(page);
    await create.getByLabel("Full name").fill(name);
    await create.getByLabel("Email").fill(email);
    await create.getByLabel("Role").selectOption({ label: "Personal Assistant" });
    await create.getByLabel("Temporary password").fill(first);
    await create.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/users\/[^/]+$/); // opens the new account

    // Five wrong passwords (from different addresses, like a spread-out attack) lock the account…
    const api = await playwright.request.newContext({ baseURL: BASE });
    for (let i = 0; i < 5; i++) {
      const res = await api.post("/api/auth/sign-in/email", { data: { email, password: `wrong-${i}-password` }, headers: { ...ORIGIN, ...freshIp() } });
      expect(res.status(), `attempt ${i + 1}`).toBe(401);
    }
    // …so even the right password is refused now.
    const locked = await api.post("/api/auth/sign-in/email", { data: { email, password: first }, headers: { ...ORIGIN, ...freshIp() } });
    expect(locked.status()).toBe(423);
    await api.dispose();

    const user = await freshBrowser(browser);
    const p = user.page;
    await p.goto("/login");
    await signIn(p, email, first);
    await expect(p.getByText(/locked/i).first()).toBeVisible();

    // Forgot password: the answer is the same whether or not the account exists.
    const since = Date.now() - 1000;
    await p.getByRole("link", { name: "Forgot password?" }).click();
    await expect(p).toHaveURL(/\/login\/forgot/);
    // Scoped to the reset form: right after the client-side move, the hidden sign-in form is still in the page.
    const forgot = p.locator("form").filter({ has: p.getByRole("button", { name: "Send reset link" }) });
    await forgot.getByLabel("Email").fill(email);
    await forgot.getByRole("button", { name: "Send reset link" }).click();
    await expect(p.getByText("If an account uses that email")).toBeVisible();

    const mail = await waitForMail(email, since);
    const url = mail.match(/https?:\/\/\S+/)?.[0];
    expect(url).toBeTruthy();
    await p.goto(url!);
    await expect(p).toHaveURL(/\/login\/reset\?token=/);
    await p.getByLabel("New password", { exact: true }).fill(second);
    await p.getByLabel("Repeat new password").fill(second);
    await p.getByRole("button", { name: "Save new password" }).click();
    await expect(p.getByText("Password changed")).toBeVisible();

    // The link works once.
    await p.goto(url!);
    await expect(p.getByText("This reset link is not valid any more")).toBeVisible();

    // The reset cleared the lock: the new password works, the old one does not.
    await p.goto("/login");
    await signIn(p, email, first);
    await expect(p.getByText(/incorrect|Too many/).first()).toBeVisible();
    await p.reload();
    await signIn(p, email, second);
    await expect(p).not.toHaveURL(/\/login/);

    // The user was told about the lock.
    await p.goto("/notifications");
    await expect(p.getByText("Sign-in locked after wrong passwords")).toBeVisible();
    await user.ctx.close();

    await blockAccount(page, name);
  });

  test("forgot password does not reveal whether an account exists", async ({ browser }) => {
    const { ctx, page } = await freshBrowser(browser);
    await page.goto("/login/forgot");
    await page.getByLabel("Email").fill(`nobody-${Date.now()}@test.local`);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText("If an account uses that email")).toBeVisible();
    await ctx.close();
  });

  test("bad or used invitation links show nothing about anyone", async ({ browser }) => {
    const { ctx, page } = await freshBrowser(browser);
    for (const token of ["not-a-token", "A".repeat(43)]) {
      await page.goto(`/invite/${token}`);
      await expect(page.getByText(/not valid|expired|already/i).first()).toBeVisible();
      await expect(page.getByLabel("Choose a password")).toHaveCount(0);
    }
    await ctx.close();
  });
});
