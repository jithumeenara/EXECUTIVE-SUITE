import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { deviceLabel } from "@/lib/device";
import { formatDateTime } from "@/lib/time";

// Sign-in security events, called from Better Auth hooks in src/lib/auth.ts.

export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_MINUTES = 15;

const normaliseEmail = (email: unknown) => (typeof email === "string" ? email.trim().toLowerCase().slice(0, 200) : "");

/**
 * Wrong passwords for names nobody has, counted like real ones (in memory, per server process), so
 * the "locked" answer does not show which user names exist.
 */
const unknownNames = new Map<string, { count: number; until: number }>();
const MAX_UNKNOWN = 5000;

/** Like a real account: the count waits until the next try, and the lock sets it back to 0. */
function recordUnknown(name: string) {
  const seen = unknownNames.get(name);
  const count = (seen?.count ?? 0) + 1;
  if (!seen && unknownNames.size >= MAX_UNKNOWN) unknownNames.delete(unknownNames.keys().next().value!);
  unknownNames.set(name, count < LOCKOUT_THRESHOLD ? { count, until: 0 } : { count: 0, until: Date.now() + LOCKOUT_MINUTES * 60_000 });
}

/** When the account for this email is locked, the time it unlocks; otherwise null. */
export async function lockedUntil(email: unknown): Promise<Date | null> {
  const e = normaliseEmail(email);
  if (!e) return null;
  const u = await prisma.user.findUnique({ where: { email: e }, select: { lockedUntil: true } });
  if (!u) {
    const seen = unknownNames.get(e);
    return seen && seen.until > Date.now() ? new Date(seen.until) : null;
  }
  return u.lockedUntil && u.lockedUntil > new Date() ? u.lockedUntil : null;
}

/** A wrong password: count it, and lock the account after LOCKOUT_THRESHOLD in a row. */
export async function recordFailedSignIn(email: unknown, ip: string | null) {
  const e = normaliseEmail(email);
  if (!e) return;
  const u = await prisma.user.findUnique({ where: { email: e }, select: { id: true, name: true } });
  if (!u) return recordUnknown(e);
  // Added up in the database: tries sent at the same moment all count.
  const { failedSignIns } = await prisma.user.update({ where: { id: u.id }, data: { failedSignIns: { increment: 1 } }, select: { failedSignIns: true } });
  if (failedSignIns < LOCKOUT_THRESHOLD) return;
  const until = new Date(Date.now() + LOCKOUT_MINUTES * 60_000);
  await prisma.$transaction(async (tx) => {
    // Of several tries arriving together only one locks, tells the person and writes the audit log.
    const locked = await tx.user.updateMany({ where: { id: u.id, failedSignIns: { gte: LOCKOUT_THRESHOLD } }, data: { failedSignIns: 0, lockedUntil: until } });
    if (locked.count === 0) return;
    await tx.notification.create({
      data: {
        userId: u.id,
        kind: "security.locked",
        severity: "critical",
        title: "Sign-in locked after wrong passwords",
        body: `${LOCKOUT_THRESHOLD} wrong passwords were entered for your account (last from ${ip ?? "an unknown address"}). Sign-in was locked until ${formatDateTime(until)}. If this was not you, change your password and tell your administrator.`,
        href: "/settings/security",
      },
    });
    await tx.auditLog.create({
      data: { actorId: null, action: "user.lockout", entityType: "user", entityId: u.id, summary: `${u.name}: sign-in locked for ${LOCKOUT_MINUTES} minutes after ${LOCKOUT_THRESHOLD} wrong passwords`, ipAddress: ip },
    });
  });
}

/** Correct password: clear the failure count. */
export async function clearFailedSignIns(email: unknown) {
  const e = normaliseEmail(email);
  if (e) await prisma.user.updateMany({ where: { email: e, OR: [{ failedSignIns: { gt: 0 } }, { lockedUntil: { not: null } }] }, data: { failedSignIns: 0, lockedUntil: null } });
}

export async function clearLockout(userId: string) {
  await prisma.user.updateMany({ where: { id: userId }, data: { failedSignIns: 0, lockedUntil: null } });
}

/**
 * A completed sign-in. Remembers the device (browser + system) and, if the user has signed in
 * before from other devices only, adds a "new sign-in" notification.
 */
export async function recordSignIn(userId: string, userAgent: string | null, ip: string | null) {
  const label = deviceLabel(userAgent);
  const deviceHash = createHash("sha256").update(label).digest("hex");
  const known = await prisma.knownDevice.findMany({ where: { userId }, select: { deviceHash: true } });
  const seen = known.some((d) => d.deviceHash === deviceHash);
  await prisma.knownDevice.upsert({
    where: { userId_deviceHash: { userId, deviceHash } },
    create: { userId, deviceHash, label, lastIp: ip },
    update: { lastSeen: new Date(), lastIp: ip },
  });
  if (!seen && known.length > 0) {
    await prisma.notification.create({
      data: {
        userId,
        kind: "security.new_device",
        severity: "warning",
        title: "New sign-in to your account",
        body: `${label}, from ${ip ?? "an unknown address"}, on ${formatDateTime(new Date())}. If this was not you, change your password now and tell your administrator.`,
        href: "/settings/security",
      },
    });
  }
}
