import "server-only";
import { prisma } from "@/lib/db";
import { cleanUsername } from "@/lib/login-name";
import { appAudit } from "@/server/audit";

// Account lockout, called from the Better Auth hooks in src/lib/auth.ts:
// 5 wrong passwords in a row lock sign-in for that name for 15 minutes.

export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_MINUTES = 15;

/**
 * Wrong passwords for names nobody has, counted like real ones (in memory, per server process), so
 * the "locked" answer does not tell which names exist.
 */
const unknownNames = new Map<string, { count: number; until: number }>();
const MAX_UNKNOWN = 5000;

function recordUnknown(name: string) {
  const seen = unknownNames.get(name);
  const count = (seen?.count ?? 0) + 1;
  if (!seen && unknownNames.size >= MAX_UNKNOWN) unknownNames.delete(unknownNames.keys().next().value!);
  unknownNames.set(name, count < LOCKOUT_THRESHOLD ? { count, until: 0 } : { count: 0, until: Date.now() + LOCKOUT_MINUTES * 60_000 });
}

/** When sign-in for this name is locked, the time it opens again; otherwise null. */
export async function lockedUntil(username: unknown): Promise<Date | null> {
  const name = cleanUsername(username);
  if (!name) return null;
  const u = await prisma.user.findUnique({ where: { username: name }, select: { lockedUntil: true } });
  if (!u) {
    const seen = unknownNames.get(name);
    return seen && seen.until > Date.now() ? new Date(seen.until) : null;
  }
  return u.lockedUntil && u.lockedUntil > new Date() ? u.lockedUntil : null;
}

/** A wrong password: count it, and lock after LOCKOUT_THRESHOLD in a row. */
export async function recordFailedSignIn(username: unknown) {
  const name = cleanUsername(username);
  if (!name) return;
  const u = await prisma.user.findUnique({ where: { username: name }, select: { id: true, name: true } });
  if (!u) return recordUnknown(name);
  // Added up in the database: tries sent at the same moment all count.
  const { failedSignIns } = await prisma.user.update({ where: { id: u.id }, data: { failedSignIns: { increment: 1 } }, select: { failedSignIns: true } });
  if (failedSignIns < LOCKOUT_THRESHOLD) return;
  const until = new Date(Date.now() + LOCKOUT_MINUTES * 60_000);
  await prisma.$transaction(async (tx) => {
    // Of several tries arriving together only one locks and writes the history.
    const locked = await tx.user.updateMany({ where: { id: u.id, failedSignIns: { gte: LOCKOUT_THRESHOLD } }, data: { failedSignIns: 0, lockedUntil: until } });
    if (locked.count === 0) return;
    await appAudit(tx, { action: "login.locked", entityType: "user", entityId: u.id, summary: `${u.name}: sign-in locked for ${LOCKOUT_MINUTES} minutes after ${LOCKOUT_THRESHOLD} wrong passwords` });
  });
}

/** The right password: clear the count. */
export async function clearFailedSignIns(username: unknown) {
  const name = cleanUsername(username);
  if (name) await prisma.user.updateMany({ where: { username: name, OR: [{ failedSignIns: { gt: 0 } }, { lockedUntil: { not: null } }] }, data: { failedSignIns: 0, lockedUntil: null } });
}
