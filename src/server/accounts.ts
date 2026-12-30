import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import type { Prisma } from "@/generated/prisma/client";
import { refuse, done, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { isUnique } from "@/lib/fund-input";
import { PASSWORD_MAX, PASSWORD_MIN, cleanUsername, loginEmail, mailProblem, maskLogin } from "@/lib/login-name";
import { cleanPersonName, dayDate, readUntil } from "@/lib/people";
import { may } from "@/lib/roles";
import { todayKey } from "@/lib/time";
import { audit, type Actor } from "@/server/audit";
import { removeStoredFile } from "@/server/files";
import { forgetAddressLocks } from "@/server/sign-in-guard";
import { dropLink } from "@/server/telegram/links";

// Logins, made and changed by the Global Admin only (the actions call authorize("accounts")).
// Deleting one takes away everything to sign in with; the row stays with its name, for the history
// and what the person entered (DECISIONS 37). Passwords never go into the history or the logs.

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

export const cleanName = (v: unknown) => cleanPersonName(v).slice(0, 120);

export interface LoginInput {
  username: unknown;
  password: unknown;
  label: unknown;
  /** The last day of a temporary login; "" = not temporary. */
  until: unknown;
  /** What the new login may add; counts from the Global Admin only. */
  addsPeople?: boolean;
  addsLogins?: boolean;
  addsMember?: boolean;
}
export interface ReadyLogin {
  username: string;
  hash: string;
  label: Label;
  until: string | null;
  addsPeople: boolean;
  addsLogins: boolean;
  addsMember: boolean;
}

/** Checks a new login's fields and hashes the password, before any transaction. */
export async function readLogin(input: LoginInput): Promise<{ ok: true; login: ReadyLogin } | { ok: false; r: ActionResult }> {
  const no = (r: ActionResult) => ({ ok: false as const, r });
  const username = cleanUsername(input.username);
  const wrong = mailProblem(username);
  if (wrong) return no(refuse(wrong, ["username"]));
  const bad = checkPassword(input.password);
  if (bad) return no(bad);
  if (!isLabel(input.label)) return no(refuse("invalid"));
  const until = readUntil(input.until);
  if (until === "bad") return no(refuse("untilWrong", ["loginUntil"]));
  if (await breachedPassword(input.password as string)) return no(refuse("breached", ["password"]));
  return { ok: true, login: { username, hash: await hashPassword(input.password as string), label: input.label, until, addsPeople: input.addsPeople === true, addsLogins: input.addsLogins === true, addsMember: input.addsMember === true } };
}

/** Adds the login, before anything else of the transaction is written: a refusal then leaves nothing behind. */
export async function insertLogin(tx: Prisma.TransactionClient, by: CurrentUser, name: string, l: ReadyLogin): Promise<{ id: string } | { no: ActionResult }> {
  // Whoever may add logins does not hand that on: a new login may add nothing until the Global Admin says so.
  const ga = may(by.role, "accounts");
  const rights = { addsPeople: ga && l.addsPeople, addsLogins: ga && l.addsLogins, addsMember: ga && l.addsMember };
  const id = randomUUID();
  // Only one login is the executive (unique index one_executive_login).
  if (l.label === "executive" && (await tx.user.count({ where: { alertLabel: "executive" } }))) return { no: refuse("executiveTaken", ["label"]) };
  // The unique indexes decide between two adds at the same moment.
  const rows = await tx.$executeRaw`INSERT INTO "user" ("id", "name", "email", "username", "displayUsername", "role", "updatedAt")
    VALUES (${id}, ${name}, ${loginEmail(l.username)}, ${l.username}, ${l.username}, 'office', now()) ON CONFLICT DO NOTHING`;
  // Only the Global Admin sees every login: anybody else is not told that somebody has this name.
  if (rows === 0) return { no: refuse(ga ? "nameTaken" : "nameNotFree", ["username"]) };
  await tx.user.update({ where: { id }, data: { alertLabel: l.label, untilDay: l.until ? dayDate(l.until) : null, passwordGiven: true, asksFirst: true, ...rights } });
  await tx.account.create({ data: { id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: l.hash } });
  await audit(tx, actorOf(by), "app", { action: "login.create", entityType: "user", entityId: id, summary: `Login added: ${name} (${maskLogin(l.username)})${l.until ? `, until ${l.until}` : ""}`, after: { name, username: maskLogin(l.username), alertLabel: l.label, until: l.until, ...rights } });
  return { id };
}

/** Ends the Telegram chat and the browsers that get this login's alerts. */
export async function endAlertWays(tx: Prisma.TransactionClient, userId: string, by: Actor, why: string) {
  await dropLink(tx, { userId }, by, "app", why);
  await tx.pushSubscription.deleteMany({ where: { userId } });
}

/** Switch a login off or on. Not one's own, not the Global Admin. Switching off ends every session. */
export async function setActive(by: CurrentUser, id: string, active: boolean): Promise<ActionResult> {
  if (id === by.id) return refuse("notSelf");
  return prisma.$transaction((tx) => switchLoginIn(tx, actorOf(by), id, active));
}

/** Everything a login can still do ends: sessions, Telegram, phone alerts, links for organisers. */
async function endUse(tx: Prisma.TransactionClient, id: string, by: Actor, why: string) {
  await tx.session.deleteMany({ where: { userId: id } });
  await endAlertWays(tx, id, by, why);
  await tx.organiserLink.updateMany({ where: { createdById: id, usedAt: null, endedAt: null }, data: { endedAt: new Date() } });
}

/** The same inside a transaction: also for a person with a login, and for a temporary one that is over. */
export async function switchLoginIn(tx: Prisma.TransactionClient, by: Actor, id: string, active: boolean, why = active ? "switched on" : "switched off"): Promise<ActionResult> {
  const [u] = await tx.$queryRaw<{ name: string; role: string; active: boolean; deletedAt: Date | null; over: boolean }[]>`SELECT "name", "role", "active", "deletedAt", coalesce("untilDay" < ${dayDate(todayKey())}::date, false) AS "over" FROM "user" WHERE "id" = ${id} FOR UPDATE`;
  if (!u || u.deletedAt) return refuse("gone");
  if (u.role === "superadmin") return refuse("notGa");
  // Already as asked (a second tap): nothing to do.
  if (u.active === active) return done(active ? "switchedOn" : "switchedOff");
  // Switched on again after its last day: from now on it is not temporary.
  await tx.user.update({ where: { id }, data: { active, switchedOffAt: active ? null : new Date(), ...(active && u.over ? { untilDay: null } : {}) } });
  if (!active) await endUse(tx, id, by, why);
  await audit(tx, by, "app", { action: active ? "login.on" : "login.off", entityType: "user", entityId: id, summary: `${u.name}: ${why}`, before: { active: u.active }, after: { active } });
  return done(active ? (u.over ? "switchedOnNoEnd" : "switchedOn") : "switchedOff");
}

/**
 * Deletes a login: nothing to sign in with is left, the user name is free again. The row stays with
 * the name, for the history. Gives the key of its photo, to remove once the transaction has held.
 */
export async function deleteLoginIn(tx: Prisma.TransactionClient, by: CurrentUser, id: string): Promise<{ r: ActionResult; photo?: string | null }> {
  if (id === by.id) return { r: refuse("notSelf") };
  // The person first, as everywhere else, so two changes at once never wait on each other.
  await tx.$queryRaw`SELECT 1 FROM "people" WHERE "userId" = ${id} FOR UPDATE`;
  const [u] = await tx.$queryRaw<{ name: string; role: string; username: string | null; photoKey: string | null; deletedAt: Date | null }[]>`SELECT "name", "role", "username", "photoKey", "deletedAt" FROM "user" WHERE "id" = ${id} FOR UPDATE`;
  if (!u || u.deletedAt) return { r: refuse("gone") };
  if (u.role === "superadmin") return { r: refuse("notGa") };
  await endUse(tx, id, actorOf(by), "login deleted");
  await tx.account.deleteMany({ where: { userId: id } });
  await tx.twoFactor.deleteMany({ where: { userId: id } });
  await tx.person.updateMany({ where: { userId: id }, data: { userId: null, version: { increment: 1 } } });
  const now = new Date();
  await tx.user.update({
    where: { id },
    data: { active: false, switchedOffAt: now, deletedAt: now, untilDay: null, username: null, displayUsername: null, email: `deleted-${id}@office.invalid`, alertLabel: "none", photoKey: null, photoType: null, photoAt: null, twoFactorEnabled: false, failedSignIns: 0, lockedUntil: null },
  });
  if (u.username) forgetAddressLocks(u.username);
  await audit(tx, actorOf(by), "app", { action: "login.delete", entityType: "user", entityId: id, summary: `Login deleted: ${u.name} (${u.username ? maskLogin(u.username) : "–"})`, before: { username: u.username ? maskLogin(u.username) : null } });
  return { r: done("loginDeleted"), photo: u.photoKey };
}

export async function deleteLogin(by: CurrentUser, id: string): Promise<ActionResult> {
  const { r, photo } = await prisma.$transaction(async (tx) => {
    const was = await tx.user.findUnique({ where: { id }, select: { photoKey: true, photoType: true, photoAt: true, person: { select: { id: true } } } });
    const d = await deleteLoginIn(tx, by, id);
    if (!d.r.ok || !d.photo || !was?.person || was.photoKey !== d.photo) return d;
    // The person stays in the list, and so does their photo.
    await tx.person.update({ where: { id: was.person.id }, data: { photoKey: was.photoKey, photoType: was.photoType, photoAt: was.photoAt } });
    return { r: d.r, photo: null };
  });
  if (photo) await removeStoredFile(photo);
  return r;
}

/** The last day of a temporary login, or "" for one that does not end. `was` is what the page showed. */
export async function setUntil(by: CurrentUser, id: string, value: unknown, was: unknown): Promise<ActionResult> {
  const until = readUntil(value);
  if (until === "bad") return refuse("untilWrong", ["loginUntil"]);
  return prisma.$transaction(async (tx) => {
    const [u] = await tx.$queryRaw<{ name: string; role: string; until: string | null; deletedAt: Date | null }[]>`SELECT "name", "role", "untilDay"::text AS "until", "deletedAt" FROM "user" WHERE "id" = ${id} FOR UPDATE`;
    if (!u || u.deletedAt) return refuse("gone");
    if (u.role === "superadmin") return refuse("notGa");
    if (u.until === until) return done("saved");
    if ((u.until ?? "") !== was) return refuse("stale");
    await tx.user.update({ where: { id }, data: { untilDay: until ? dayDate(until) : null } });
    await audit(tx, actorOf(by), "app", { action: "login.until", entityType: "user", entityId: id, summary: `${u.name}: ${until ? `temporary login until ${until}` : "login no longer temporary"}`, before: { until: u.until }, after: { until } });
    return done("saved");
  });
}

export interface Rights {
  addsPeople: boolean;
  addsLogins: boolean;
  addsMember: boolean;
}

const LABELS = ["executive", "pa", "none"] as const;
type Label = (typeof LABELS)[number];
const isLabel = (v: unknown): v is Label => typeof v === "string" && (LABELS as readonly string[]).includes(v);

/** What a login may add: new people, new logins (Global Admin). `was`: what the page showed. */
export async function setRights(by: CurrentUser, id: string, now: Rights, was: Rights): Promise<ActionResult> {
  if (!may(by.role, "accounts")) return refuse("notAllowed");
  return prisma.$transaction(async (tx) => {
    const [u] = await tx.$queryRaw<({ name: string; role: string } & Rights)[]>`SELECT "name", "role", "addsPeople", "addsLogins", "addsMember" FROM "user" WHERE "id" = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
    if (!u) return refuse("gone");
    if (u.role === "superadmin") return refuse("notGa");
    const same = (a: Rights) => a.addsPeople === u.addsPeople && a.addsLogins === u.addsLogins && a.addsMember === u.addsMember;
    if (same(now)) return done("saved");
    if (!same(was)) return refuse("stale");
    await tx.user.update({ where: { id }, data: now });
    const yes = (on: boolean) => (on ? "yes" : "no");
    await audit(tx, actorOf(by), "app", { action: "login.rights", entityType: "user", entityId: id, summary: `${u.name}: may add people: ${yes(now.addsPeople)}, may add logins: ${yes(now.addsLogins)}, may add the member's login: ${yes(now.addsMember)}`, before: { addsPeople: u.addsPeople, addsLogins: u.addsLogins, addsMember: u.addsMember }, after: { ...now } });
    return done("saved");
  });
}

/** Which alerts this login gets: as the executive, as a PA, or none. No rights come with it. */
export async function setAlertLabel(by: CurrentUser, id: string, label: unknown, was: unknown): Promise<ActionResult> {
  if (!isLabel(label)) return refuse("invalid");
  try {
    return await prisma.$transaction(async (tx) => {
      const [u] = await tx.$queryRaw<{ name: string; role: string; alertLabel: string }[]>`SELECT "name", "role", "alertLabel" FROM "user" WHERE "id" = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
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
    const [u] = await tx.$queryRaw<{ name: string; role: string; username: string | null }[]>`SELECT "name", "role", "username" FROM "user" WHERE "id" = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
    if (!u) return refuse("notAllowed");
    // The Global Admin changes their own password under Settings → Change password.
    if (u.role === "superadmin") return refuse("notGa");
    const changed = await tx.account.updateMany({ where: { userId: id, providerId: "credential" }, data: { password: hash } });
    if (changed.count === 0) await tx.account.create({ data: { id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: hash } });
    await tx.session.deleteMany({ where: { userId: id } });
    await tx.user.update({ where: { id }, data: { failedSignIns: 0, lockedUntil: null, passwordGiven: true, asksFirst: true } });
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
    const [u] = await tx.$queryRaw<{ name: string }[]>`SELECT "name" FROM "user" WHERE "id" = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
    if (!u) return refuse("notAllowed");
    if (u.name === name) return done("saved");
    if (u.name !== was) return refuse("stale");
    await tx.user.update({ where: { id }, data: { name } });
    await audit(tx, actorOf(by), "app", { action: "login.rename", entityType: "user", entityId: id, summary: `Name changed: ${u.name} → ${name}`, before: { name: u.name }, after: { name } });
    return done("saved");
  });
}

/** Another mail ID to sign in with. `was`: what the page showed. The caller has checked who may. */
export async function setLoginName(by: CurrentUser, id: string, mailIn: unknown, was: unknown): Promise<ActionResult> {
  const mail = cleanUsername(mailIn);
  const wrong = mailProblem(mail);
  if (wrong) return refuse(wrong, ["username"]);
  try {
    return await prisma.$transaction(async (tx) => {
      const [u] = await tx.$queryRaw<{ name: string; role: string; username: string | null }[]>`SELECT "name", "role", "username" FROM "user" WHERE "id" = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
      if (!u) return refuse("gone");
      if (u.role === "superadmin" && id !== by.id) return refuse("notGa");
      if (u.username === mail) return done("saved");
      if ((u.username ?? "") !== was) return refuse("stale");
      await tx.user.update({ where: { id }, data: { username: mail, displayUsername: mail, email: loginEmail(mail) } });
      if (u.username) forgetAddressLocks(u.username);
      await audit(tx, actorOf(by), "app", { action: "login.username", entityType: "user", entityId: id, summary: `${u.name}: signs in as ${maskLogin(mail)}`, before: { username: u.username ? maskLogin(u.username) : null }, after: { username: maskLogin(mail) } });
      return done("mailSaved");
    });
  } catch (err) {
    if (isUnique(err)) return refuse("nameTaken", ["username"]);
    throw err;
  }
}

/** Somebody lost their phone and the spare codes: two-step sign-in ends, and every device is signed out (Global Admin). */
export async function endTwoStepOf(by: CurrentUser, id: string): Promise<ActionResult> {
  if (!may(by.role, "accounts")) return refuse("notAllowed");
  if (id === by.id) return refuse("notSelf");
  return prisma.$transaction(async (tx) => {
    const [u] = await tx.$queryRaw<{ name: string; role: string; on: boolean }[]>`SELECT "name", "role", "twoFactorEnabled" AS "on" FROM "user" WHERE "id" = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
    if (!u) return refuse("gone");
    if (u.role === "superadmin") return refuse("notGa");
    await tx.twoFactor.deleteMany({ where: { userId: id } });
    if (!u.on) return done("twoStepOff");
    await tx.user.update({ where: { id }, data: { twoFactorEnabled: false } });
    await tx.session.deleteMany({ where: { userId: id } });
    await audit(tx, actorOf(by), "app", { action: "two_step.off", entityType: "user", entityId: id, summary: `${u.name}: two-step sign-in turned off for them; signed out everywhere` });
    return done("twoStepOff");
  });
}

/** Signs one device of a login out, or all of them (`session` null). Global Admin only. */
export async function endDevicesOf(by: CurrentUser, id: string, session: string | null): Promise<ActionResult> {
  if (!may(by.role, "accounts")) return refuse("notAllowed");
  if (id === by.id) return refuse("notSelf");
  return prisma.$transaction(async (tx) => {
    const [u] = await tx.$queryRaw<{ name: string; role: string }[]>`SELECT "name", "role" FROM "user" WHERE "id" = ${id} FOR UPDATE`;
    if (!u) return refuse("gone");
    if (u.role === "superadmin") return refuse("notGa");
    // Already gone (a second tap) is fine.
    const { count } = await tx.session.deleteMany({ where: { userId: id, ...(session ? { id: session } : {}) } });
    if (count) await audit(tx, actorOf(by), "app", { action: session ? "session.end" : "session.end_all", entityType: "user", entityId: id, summary: `${u.name}: ${session ? "one device" : `${count} device${count === 1 ? "" : "s"}`} signed out` });
    return done(session ? "deviceOut" : "devicesOut");
  });
}
