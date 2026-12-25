import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import type { Prisma } from "@/generated/prisma/client";
import { refuse, done, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { isUnique } from "@/lib/fund-input";
import { PASSWORD_MAX, PASSWORD_MIN, USERNAME_RE, cleanUsername, loginEmail } from "@/lib/login-name";
import { audit, type Actor } from "@/server/audit";
import { forgetAddressLocks } from "@/server/sign-in-guard";
import { dropLink } from "@/server/telegram/links";

// Logins, made and changed by the Global Admin only (the actions call authorize("accounts")).
// Never deleted: a login is switched off, so the history keeps its name. Passwords never go into
// the history or the logs.

export function checkPassword(pw: unknown): ActionResult | null {
  if (typeof pw !== "string" || pw.length < PASSWORD_MIN) return refuse("shortPassword", ["password"]);
  if (pw.length > PASSWORD_MAX) return refuse("longPassword", ["password"]);
  return null;
}

/**
 * True when the password is in Have I Been Pwned's list of breached passwords, as the sign-in
 * library checks a person's own change (security review 24 Dec 2026, item 6). Only the first 5
 * characters of the SHA-1 hash leave the server (k-anonymity), never the password. When the
 * service cannot be reached the password is not refused (the length rules still hold).
 */
export async function breachedPassword(pw: string): Promise<boolean> {
  const hash = createHash("sha1").update(pw).digest("hex").toUpperCase();
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, { headers: { "Add-Padding": "true" }, signal: AbortSignal.timeout(4000), cache: "no-store" });
    if (!res.ok) return false;
    const rest = hash.slice(5);
    return (await res.text()).split("\n").some((line) => {
      const [suffix, count] = line.trim().split(":");
      return suffix === rest && Number(count) > 0;
    });
  } catch {
    console.warn("Breached-password check could not be reached");
    return false;
  }
}

/** No control or direction characters (the two joiners Malayalam needs stay), and at least one letter. */
export const cleanName = (v: unknown) => {
  if (typeof v !== "string") return "";
  const name = v.replace(/(?![\u200c\u200d])[\p{Cc}\p{Cf}]/gu, " ").trim().replace(/\s+/g, " ").slice(0, 120);
  return /\p{L}/u.test(name) ? name : "";
};

export async function createLogin(by: CurrentUser, input: { name: unknown; username: unknown; password: unknown }): Promise<ActionResult> {
  const name = cleanName(input.name);
  if (!name) return refuse("nameMissing", ["name"]);
  const username = cleanUsername(input.username);
  if (!USERNAME_RE.test(username)) return refuse("badUsername", ["username"]);
  const bad = checkPassword(input.password);
  if (bad) return bad;
  if (await breachedPassword(input.password as string)) return refuse("breached", ["password"]);
  const hash = await hashPassword(input.password as string);
  const id = randomUUID();
  const made = await prisma.$transaction(async (tx) => {
    // The unique index on username decides between two adds at the same moment.
    const rows = await tx.$executeRaw`INSERT INTO "user" ("id", "name", "email", "username", "displayUsername", "role", "updatedAt")
      VALUES (${id}, ${name}, ${loginEmail(username)}, ${username}, ${username}, 'office', now()) ON CONFLICT DO NOTHING`;
    if (rows === 0) return false;
    await tx.account.create({ data: { id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: hash } });
    await audit(tx, actorOf(by), "app", { action: "login.create", entityType: "user", entityId: id, summary: `Login added: ${name} (${username})`, after: { name, username } });
    return true;
  });
  return made ? done("loginAdded") : refuse("nameTaken", ["username"]);
}

/** Ends the Telegram chat and the browsers that get this login's alerts. */
export async function endAlertWays(tx: Prisma.TransactionClient, userId: string, by: Actor, why: string) {
  await dropLink(tx, { userId }, by, "app", why);
  await tx.pushSubscription.deleteMany({ where: { userId } });
}

/** Switch a login off or on. Not one's own, not the Global Admin. Switching off ends every session. */
export async function setActive(by: CurrentUser, id: string, active: boolean): Promise<ActionResult> {
  if (id === by.id) return refuse("notSelf");
  return prisma.$transaction(async (tx) => {
    const [u] = await tx.$queryRaw<{ name: string; role: string; active: boolean }[]>`SELECT "name", "role", "active" FROM "user" WHERE "id" = ${id} FOR UPDATE`;
    if (!u) return refuse("notAllowed");
    if (u.role === "superadmin") return refuse("notGa");
    // Already as asked (a second tap): nothing to do.
    if (u.active === active) return done(active ? "switchedOn" : "switchedOff");
    await tx.user.update({ where: { id }, data: { active, switchedOffAt: active ? null : new Date() } });
    if (!active) {
      await tx.session.deleteMany({ where: { userId: id } });
      await endAlertWays(tx, id, actorOf(by), "switched off");
      // Links for organisers this login made stop too.
      await tx.organiserLink.updateMany({ where: { createdById: id, usedAt: null, endedAt: null }, data: { endedAt: new Date() } });
    }
    await audit(tx, actorOf(by), "app", {
      action: active ? "login.on" : "login.off",
      entityType: "user",
      entityId: id,
      summary: `${u.name}: ${active ? "switched on" : "switched off"}`,
      before: { active: u.active },
      after: { active },
    });
    return done(active ? "switchedOn" : "switchedOff");
  });
}

const LABELS = ["executive", "pa", "none"] as const;

/** Which alerts this login gets: as the executive, as a PA, or none. No rights come with it. */
export async function setAlertLabel(by: CurrentUser, id: string, label: unknown, was: unknown): Promise<ActionResult> {
  if (typeof label !== "string" || !(LABELS as readonly string[]).includes(label)) return refuse("invalid");
  try {
    return await prisma.$transaction(async (tx) => {
      const [u] = await tx.$queryRaw<{ name: string; role: string; alertLabel: string }[]>`SELECT "name", "role", "alertLabel" FROM "user" WHERE "id" = ${id} FOR UPDATE`;
      if (!u) return refuse("notAllowed");
      if (u.role === "superadmin") return refuse("notGa");
      if (u.alertLabel === label) return done("saved");
      if (u.alertLabel !== was) return refuse("stale");
      await tx.user.update({ where: { id }, data: { alertLabel: label } });
      await audit(tx, actorOf(by), "app", { action: "login.alerts", entityType: "user", entityId: id, summary: `${u.name}: alerts as ${label}`, before: { alertLabel: u.alertLabel }, after: { alertLabel: label } });
      return done("saved");
    });
  } catch (err) {
    // Only one login is the executive (unique index one_executive_login).
    if (isUnique(err)) return refuse("executiveTaken");
    throw err;
  }
}

/** A new password from the Global Admin; the person is signed out everywhere. */
export async function setPassword(by: CurrentUser, id: string, password: unknown): Promise<ActionResult> {
  const bad = checkPassword(password);
  if (bad) return bad;
  if (await breachedPassword(password as string)) return refuse("breached", ["password"]);
  const hash = await hashPassword(password as string);
  return prisma.$transaction(async (tx) => {
    const [u] = await tx.$queryRaw<{ name: string; role: string; username: string | null }[]>`SELECT "name", "role", "username" FROM "user" WHERE "id" = ${id} FOR UPDATE`;
    if (!u) return refuse("notAllowed");
    // The Global Admin changes their own password under Settings → Change password.
    if (u.role === "superadmin") return refuse("notGa");
    const changed = await tx.account.updateMany({ where: { userId: id, providerId: "credential" }, data: { password: hash } });
    if (changed.count === 0) await tx.account.create({ data: { id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: hash } });
    await tx.session.deleteMany({ where: { userId: id } });
    await tx.user.update({ where: { id }, data: { failedSignIns: 0, lockedUntil: null } });
    // Whoever knew the old password may have linked a chat or a browser of their own.
    await endAlertWays(tx, id, actorOf(by), "new password");
    if (u.username) forgetAddressLocks(u.username);
    await audit(tx, actorOf(by), "app", { action: "login.password", entityType: "user", entityId: id, summary: `${u.name}: new password set; signed out everywhere` });
    return done("passwordSet");
  });
}

/** A new name; `was` is the name the page showed, so a change made meanwhile is not overwritten. */
export async function rename(by: CurrentUser, id: string, nameIn: unknown, was: unknown): Promise<ActionResult> {
  const name = cleanName(nameIn);
  if (!name) return refuse("nameMissing", ["name"]);
  return prisma.$transaction(async (tx) => {
    const [u] = await tx.$queryRaw<{ name: string }[]>`SELECT "name" FROM "user" WHERE "id" = ${id} FOR UPDATE`;
    if (!u) return refuse("notAllowed");
    if (u.name === name) return done("saved");
    if (u.name !== was) return refuse("stale");
    await tx.user.update({ where: { id }, data: { name } });
    await audit(tx, actorOf(by), "app", { action: "login.rename", entityType: "user", entityId: id, summary: `Name changed: ${u.name} → ${name}`, before: { name: u.name }, after: { name } });
    return done("saved");
  });
}
