import { createHmac } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage } from "./helpers";

// Settings → Security: signed-in devices with sign out (everybody) and two-step sign-in (every
// login). The test server and database only; whatever happens, two-step ends switched off.

const wipe = async () => {
  await query(`DELETE FROM "two_factor"`);
  await query(`UPDATE "user" SET "twoFactorEnabled" = false`);
  await query(`DELETE FROM "rateLimit"`);
  await query(`DELETE FROM "session"`);
};
test.beforeAll(wipe);
test.afterAll(wipe);

/** What the code app shows now (RFC 6238, SHA-1, 6 digits, 30 seconds). */
function codeOf(secret: string, at = Date.now()): string {
  const bits = [...secret.replace(/=+$/, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac("sha1", key).update(step).digest();
  const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

async function typePassword(browser: Browser, who: "ga" | "two"): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const l = login(who);
  await page.goto("/login");
  await page.getByLabel("Mail ID or user name").fill(l.username);
  await page.getByLabel("Password").fill(l.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  return page;
}

test("signed-in devices: one's own only, and a signed-out one is out at once", async ({ browser }) => {
  const page = await signedInPage(browser, "two");
  const clean = noConsoleErrors(page);
  const other = await typePassword(browser, "two");
  await other.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto("/settings/security");
  const list = page.getByTestId("devices");
  await expect(list.getByText("This device")).toHaveCount(1);
  // Two-step sign-in is there for an office login too (owner, 30 Dec 2026).
  await expect(page.getByRole("link", { name: /Two-step sign-in \(MFA\).*Not on/ })).toBeVisible();
  const mine = await query<{ n: string }>(`SELECT count(*)::text n FROM "session" s JOIN "user" u ON u."id" = s."userId" WHERE u."username" = $1 AND s."expiresAt" > (now() AT TIME ZONE 'UTC')`, [login("two").username]);
  await expect(list.getByRole("listitem")).toHaveCount(Number(mine[0].n));

  // Somebody else's session id is not touched.
  const [ga] = await query<{ id: string }>(`INSERT INTO "session" ("id","token","userId","expiresAt","updatedAt") SELECT gen_random_uuid()::text, md5(random()::text), "id", (now() AT TIME ZONE 'UTC') + interval '1 hour', now() FROM "user" WHERE "role" = 'superadmin' RETURNING "id"`);
  // The request itself is changed: a value written into the page would be put back by React.
  // Decision 44: the sign-out asks in a popup first; the id sits in the popup's form.
  await list.getByRole("button", { name: /Sign out/ }).first().click();
  const ask = page.getByRole("alertdialog", { name: "Sign out there?" });
  const own = await ask.locator('input[name="id"]').inputValue();
  let sent = false;
  await page.route("**/settings/security", async (route) => {
    const body = route.request().postDataBuffer()?.toString("latin1");
    if (!body?.includes(own)) return route.continue();
    sent = true;
    return route.continue({ postData: Buffer.from(body.replaceAll(own, ga.id), "latin1") });
  });
  const answered = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/settings/security"));
  await ask.getByRole("button", { name: "OK" }).click();
  await answered;
  expect(sent).toBe(true);
  await page.unroute("**/settings/security");
  // Neither the other person's session nor one's own is ended.
  expect(await query(`SELECT 1 FROM "session" WHERE "id" = $1`, [own])).toHaveLength(1);
  expect(await query(`SELECT 1 FROM "session" WHERE "id" = $1`, [ga.id])).toHaveLength(1);
  await query(`DELETE FROM "session" WHERE "id" = $1`, [ga.id]);

  await page.reload();
  await page.getByRole("button", { name: "Sign out all other devices" }).click();
  await page.getByRole("alertdialog", { name: "Sign out there?" }).getByRole("button", { name: "OK" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await other.goto("/settings");
  await expect(other).toHaveURL(/\/login/);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/settings$/);
  clean();
  await other.context().close();
});

test("two-step sign-in: set up, asked at sign-in, spare codes work once, and off again", async ({ browser }) => {
  const page = await signedInPage(browser, "ga");
  await page.goto("/settings/security/two-step");
  await expect(page.getByText("Somebody who learns your password still cannot get in.")).toBeVisible();
  await page.getByRole("button", { name: "I have it" }).click();
  await page.getByRole("textbox", { name: "Your password" }).fill("not the password");
  await page.getByRole("button", { name: "Set up" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "not right" })).toBeVisible();
  await page.getByRole("textbox", { name: "Your password" }).fill(login("ga").password);
  await page.getByRole("button", { name: "Set up" }).click();
  const secret = (await page.locator(".two-step-key").innerText()).trim();
  // On the same phone the code app opens with a tap.
  await expect(page.getByRole("link", { name: "Open the code app" })).toHaveAttribute("href", /^otpauth:\/\/totp\//);
  await expect(page.getByTestId("spare-codes")).toHaveCount(0);
  await page.getByRole("button", { name: "Added, go on" }).click();
  // Nothing is on until a code is typed; a wrong one does not count.
  await page.getByLabel("Code from the app").fill(codeOf(secret) === "123456" ? "654321" : "123456");
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("That code is not right")).toBeVisible();
  expect((await query<{ on: boolean }>(`SELECT "twoFactorEnabled" "on" FROM "user" WHERE "role" = 'superadmin'`))[0].on).toBe(false);
  await page.getByLabel("Code from the app").fill(codeOf(secret));
  await page.getByRole("button", { name: "Turn on" }).click();
  // The spare codes are shown once it is on, until they are kept.
  await expect(page.getByTestId("spare-codes").getByRole("listitem")).toHaveCount(10);
  const spare = await page.getByTestId("spare-codes").getByRole("listitem").allInnerTexts();
  expect(spare).toHaveLength(10);
  await page.getByRole("button", { name: "I have kept them" }).click();
  await page.waitForURL(/\/settings\/security$/);
  // This device stays signed in, the others are out, and nothing readable is kept.
  await expect(page.getByTestId("devices").getByRole("listitem")).toHaveCount(1);
  const [row] = await query<{ secret: string; backupCodes: string }>(`SELECT "secret", "backupCodes" FROM "two_factor"`);
  expect(row.secret).not.toContain(secret);
  expect(row.backupCodes).not.toContain(spare[0]);

  // The password alone opens nothing.
  const other = await typePassword(browser, "ga");
  await expect(other.getByLabel("6-digit code")).toBeVisible();
  await other.goto("/settings/system");
  await expect(other).toHaveURL(/\/login/);
  await other.context().close();

  // "Trust this device" cannot be asked for.
  const by = await typePassword(browser, "ga");
  await expect(by.getByLabel("6-digit code")).toBeVisible();
  const trust = await by.request.post("/api/auth/two-factor/verify-totp", { data: { code: codeOf(secret), trustDevice: true }, headers: { origin: new URL(by.url()).origin } });
  expect(trust.status()).toBe(400);
  await by.getByLabel("6-digit code").fill(codeOf(secret) === "123456" ? "654321" : "123456");
  await by.getByRole("button", { name: "Sign in" }).click();
  await expect(by.getByRole("alert").first()).toContainText("not right");
  await by.getByLabel("6-digit code").fill(codeOf(secret));
  await by.getByRole("button", { name: "Sign in" }).click();
  await by.waitForURL((u) => !u.pathname.startsWith("/login"));
  await by.context().close();

  await query(`DELETE FROM "rateLimit"`);
  // A spare code works once.
  const first = await typePassword(browser, "ga");
  await first.getByRole("button", { name: "Use a spare code" }).click();
  await first.getByLabel("Spare code").fill(spare[0]);
  await first.getByRole("button", { name: "Sign in" }).click();
  await first.waitForURL((u) => !u.pathname.startsWith("/login"));
  await first.context().close();
  const again = await typePassword(browser, "ga");
  await again.getByRole("button", { name: "Use a spare code" }).click();
  await again.getByLabel("Spare code").fill(spare[0]);
  await again.getByRole("button", { name: "Sign in" }).click();
  await expect(again.getByRole("alert").first()).toContainText("not right");
  await again.context().close();

  await page.goto("/settings/security/two-step");
  await expect(page.getByTestId("spare-codes")).toHaveCount(0);
  // Off needs a code too, not only the password.
  const off = async (code: string) => {
    await page.getByRole("textbox", { name: "Your password" }).fill(login("ga").password);
    await page.getByLabel("Code from the app, or a spare code").fill(code);
    await page.getByRole("button", { name: "Turn off" }).click();
  };
  await off(spare[0]);
  await expect(page.getByText("That code is not right")).toBeVisible();
  expect(await query(`SELECT 1 FROM "two_factor"`)).toHaveLength(1);

  // The tenth wrong code in a row at sign-in: locked, in the history once, and told on this page.
  await query(`UPDATE "two_factor" SET "failedVerificationCount" = 9`);
  await query(`DELETE FROM "rateLimit"`);
  const guess = await typePassword(browser, "ga");
  await guess.getByRole("button", { name: "Use a spare code" }).click();
  for (const say of ["not right", "Too many wrong codes"]) {
    await guess.getByLabel("Spare code").fill("aaaaa-bbbbb");
    await guess.getByRole("button", { name: "Sign in" }).click();
    await expect(guess.getByRole("alert").first()).toContainText(say);
  }
  await guess.context().close();
  expect(await query(`SELECT 1 FROM "audit_logs" WHERE "action" = 'login.code_locked' AND "createdAt" > (now() AT TIME ZONE 'UTC') - interval '2 minutes'`)).toHaveLength(1);
  await page.goto("/settings/security");
  await expect(page.getByText("Somebody typed your right password")).toBeVisible();
  await page.goto("/settings/security/two-step");
  await off(spare[1]);
  await expect(page.getByRole("button", { name: "I have it" })).toBeVisible();
  expect(await query(`SELECT 1 FROM "two_factor"`)).toHaveLength(0);
  const done = await query<{ action: string }>(`SELECT "action" FROM "audit_logs" WHERE "action" LIKE 'two_step.%' ORDER BY "createdAt" DESC LIMIT 2`);
  expect(done.map((d) => d.action)).toEqual(["two_step.off", "two_step.on"]);
});

test("two-step cannot be turned on or off over HTTP", async ({ browser }) => {
  const page = await signedInPage(browser, "two");
  for (const p of ["enable", "disable", "get-totp-uri", "generate-backup-codes"]) {
    const r = await page.request.post(`/api/auth/two-factor/${p}`, { data: { password: login("two").password }, headers: { origin: "http://localhost:3200" } });
    expect(r.status()).toBe(404);
  }
  expect(await query(`SELECT 1 FROM "two_factor"`)).toHaveLength(0);
});
