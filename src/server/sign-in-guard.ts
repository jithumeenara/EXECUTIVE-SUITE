import "server-only";
import { prisma } from "@/lib/db";
import { cleanUsername } from "@/lib/login-name";
import { appAudit } from "@/server/audit";

// Account lockout, called from the Better Auth hooks in src/lib/auth.ts and from the password
// change. Two locks (security review 24 Dec 2026, item 1):
//   - a name from one address: 5 wrong passwords lock that name from that address for 15 minutes;
//   - a name from anywhere: 30 wrong passwords lock it for everybody for 15 minutes.
// So a stranger who knows a name can no longer keep its owner out with 5 tries, and guessing from
// many addresses still stops. The address is the one Nginx sets (X-Real-IP); without one (local
// development) every try counts as the same address.

export const LOCKOUT_THRESHOLD = 5;
export const NAME_LOCK_THRESHOLD = 30;
export const LOCKOUT_MINUTES = 15;

const MAX_KEPT = 5000;

type Counts = Map<string, { count: number; until: number }>;
type Kept = { fromAddress: Counts; unknownNames: Counts; tries?: Map<string, Promise<unknown>> };
// In memory (one office server), kept on globalThis: the sign-in route and the password change's
// Server Action can each load their own copy of this module, and both must see the same counts.
const kept = globalThis as unknown as { esSignInGuard?: Kept };
kept.esSignInGuard ??= { fromAddress: new Map(), unknownNames: new Map() };
/** Wrong passwords per name and address. */
const fromAddress = kept.esSignInGuard.fromAddress;
/** Names nobody has, counted like real ones, so the "locked" answer does not tell which exist. */
const unknownNames = kept.esSignInGuard.unknownNames;

const tries = (kept.esSignInGuard.tries ??= new Map());

/**
 * Typing one's own password again (Telegram link, new password): tries for one name wait for each
 * other, so many sent at the same moment cannot all be checked before the first wrong one counts.
 */
export async function oneTryAtATime<T>(username: string, check: () => Promise<T>): Promise<T> {
  const name = cleanUsername(username);
  const before = tries.get(name) ?? Promise.resolve();
  const mine = before.then(check, check);
  const settled = mine.catch(() => undefined);
  tries.set(name, settled);
  try {
    return await mine;
  } finally {
    if (tries.get(name) === settled) tries.delete(name);
  }
}

/**
 * The caller's address as Nginx gives it (never the client's own X-Forwarded-For). An IPv6 address
 * counts by its /64, as Better Auth's own rate limit does: one connection usually has a whole /64.
 */
export function clientAddress(headers: Headers | null | undefined): string {
  const ip = (headers?.get("x-real-ip") ?? "").trim().toLowerCase().slice(0, 64);
  if (!ip.includes(":")) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped) return mapped[1];
  const [head, tail = ""] = ip.split("::");
  const a = head ? head.split(":") : [];
  const b = ip.includes("::") && tail ? tail.split(":") : [];
  const groups = ip.includes("::") ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

function bump(map: Map<string, { count: number; until: number }>, key: string, threshold: number): void {
  const seen = map.get(key);
  if (seen && seen.until > Date.now()) return;
  const count = (seen && seen.until === 0 ? seen.count : 0) + 1;
  if (!seen && map.size >= MAX_KEPT) {
    // Full: make room only by forgetting a count that holds no lock (security review 24 Dec 2026,
    // low 1). A flood of tries can then never clear a lock that is still running.
    const now = Date.now();
    let free: string | undefined;
    for (const [k, v] of map) {
      if (v.until <= now) {
        free = k;
        break;
      }
    }
    if (free === undefined) return;
    map.delete(free);
  }
  map.set(key, count >= threshold ? { count: 0, until: Date.now() + LOCKOUT_MINUTES * 60_000 } : { count, until: 0 });
}

const lockedIn = (map: Map<string, { count: number; until: number }>, key: string) => {
  const seen = map.get(key);
  return seen && seen.until > Date.now() ? new Date(seen.until) : null;
};

/** When sign-in for this name (from this address) is locked, the time it opens again; otherwise null. */
export async function lockedUntil(username: unknown, address = ""): Promise<Date | null> {
  const name = cleanUsername(username);
  if (!name) return null;
  const here = lockedIn(fromAddress, `${name}|${address}`);
  if (here) return here;
  const u = await prisma.user.findUnique({ where: { username: name }, select: { lockedUntil: true } });
  if (!u) return lockedIn(unknownNames, name);
  return u.lockedUntil && u.lockedUntil > new Date() ? u.lockedUntil : null;
}

/** A wrong password: count it for the name and address, and for the name alone. */
export async function recordFailedSignIn(username: unknown, address = "") {
  const name = cleanUsername(username);
  if (!name) return;
  bump(fromAddress, `${name}|${address}`, LOCKOUT_THRESHOLD);
  const u = await prisma.user.findUnique({ where: { username: name }, select: { id: true, name: true } });
  if (!u) {
    bump(unknownNames, name, NAME_LOCK_THRESHOLD);
    return;
  }
  // Added up in the database: tries sent at the same moment all count.
  const { failedSignIns } = await prisma.user.update({ where: { id: u.id }, data: { failedSignIns: { increment: 1 } }, select: { failedSignIns: true } });
  if (failedSignIns < NAME_LOCK_THRESHOLD) return;
  const until = new Date(Date.now() + LOCKOUT_MINUTES * 60_000);
  await prisma.$transaction(async (tx) => {
    // Of several tries arriving together only one locks and writes the history.
    const locked = await tx.user.updateMany({ where: { id: u.id, failedSignIns: { gte: NAME_LOCK_THRESHOLD } }, data: { failedSignIns: 0, lockedUntil: until } });
    if (locked.count === 0) return;
    await appAudit(tx, { action: "login.locked", entityType: "user", entityId: u.id, summary: `${u.name}: sign-in locked for ${LOCKOUT_MINUTES} minutes after ${NAME_LOCK_THRESHOLD} wrong passwords` });
  });
}

/** The right password: clear the counts of this name (and of this address for it). */
export async function clearFailedSignIns(username: unknown, address = "") {
  const name = cleanUsername(username);
  if (!name) return;
  fromAddress.delete(`${name}|${address}`);
  await prisma.user.updateMany({ where: { username: name, OR: [{ failedSignIns: { gt: 0 } }, { lockedUntil: { not: null } }] }, data: { failedSignIns: 0, lockedUntil: null } });
}

/** After the Global Admin sets a new password: the address locks of that name go too. */
export function forgetAddressLocks(username: unknown) {
  const name = cleanUsername(username);
  if (!name) return;
  for (const k of fromAddress.keys()) if (k.startsWith(`${name}|`)) fromAddress.delete(k);
}
