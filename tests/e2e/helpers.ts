import { createHmac, randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";

export type DemoRole = "superadmin" | "admin" | "pa" | "executive";

/** Demo logins written by `npm run db:seed` (git-ignored). */
export function demoLogin(role: DemoRole): { email: string; password: string } {
  const all = JSON.parse(readFileSync(join(process.cwd(), ".dev", "demo-logins.json"), "utf8"));
  return all[role];
}

export const authFile = (role: DemoRole) => join(process.cwd(), ".dev", "auth-e2e", `${role}.json`);

/** Phone, tablet portrait, tablet landscape, desktop (definition of done). */
export const WIDTHS = [
  { name: "phone-390", width: 390, height: 844 },
  { name: "tablet-820", width: 820, height: 1180 },
  { name: "tablet-1180", width: 1180, height: 820 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

/** Random password that is long and never found in breach lists (HIBP check). */
export function strongPassword(): string {
  return `E2e-${randomBytes(15).toString("base64url")}`;
}

/** Fresh client address per call, so the sign-in rate limit (5 a minute per address) does not slow tests. */
export function freshIp(): Record<string, string> {
  const b = randomBytes(3);
  return { "x-real-ip": `10.${b[0]}.${b[1]}.${b[2] || 1}` };
}

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s), as Google / Microsoft Authenticator compute it. */
export function totp(base32Secret: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of base32Secret.replace(/=+$/, "").toUpperCase()) {
    const v = alphabet.indexOf(ch);
    if (v < 0) throw new Error("bad base32");
    bits += v.toString(2).padStart(5, "0");
  }
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}

/** Newest dev-outbox mail (.dev/mail) sent to `to` after `since`, waiting up to 20 s. */
export async function waitForMail(to: string, since: number): Promise<string> {
  const dir = join(process.cwd(), ".dev", "mail");
  for (let i = 0; i < 40; i++) {
    if (existsSync(dir)) {
      for (const f of readdirSync(dir).sort().reverse()) {
        const p = join(dir, f);
        if (statSync(p).mtimeMs < since) continue;
        const text = readFileSync(p, "utf8");
        if (text.startsWith(`To: ${to}\n`)) return text;
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No mail for ${to}`);
}

/** A value from the environment or the project's .env file (for tests that read the database). */
export function envValue(name: string): string {
  if (process.env[name]) return process.env[name]!;
  const line = readFileSync(join(process.cwd(), ".env"), "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${name}=`));
  if (!line) throw new Error(`${name} is not set`);
  return line.slice(name.length + 1).replace(/^["']|["']$/g, "");
}

/** Users and roles: opens the "Add user" popup and returns it. */
export async function openAddUser(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Add user" }).click();
  const dialog = page.getByRole("dialog", { name: /Add a user/ });
  await dialog.getByLabel("Full name").waitFor();
  return dialog;
}

/** Users and roles: opens the "Invite" popup and returns it. */
export async function openInvite(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Invite someone" });
  await dialog.getByLabel("Full name").waitFor();
  return dialog;
}
