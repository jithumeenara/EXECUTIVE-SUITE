import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { istDayRange } from "@/lib/time";
import { membersAmong } from "@/server/member-people";

// Who may say "a break now" and send where they are (owner, 27 Dec 2026): somebody going along on that trip,
// its driver, and the member's own login. Nobody at a desk, whatever their role; everybody may see it.

type Db = Pick<Prisma.TransactionClient, "trip" | "person" | "user" | "member">;
export interface Who {
  userId?: string | null;
  personId?: string | null;
}
const isMember = async (db: Db, w: Who) => !!w.userId && (await db.user.count({ where: { id: w.userId, active: true, alertLabel: "executive" } })) > 0;
const rowsOf = async (db: Db, w: Who) => (w.personId ? [w.personId] : w.userId ? (await db.person.findMany({ where: { userId: w.userId, active: true }, select: { id: true } })).map((p) => p.id) : []);
const onIt = (ids: string[]) => ({ OR: [{ driverId: { in: ids } }, { people: { some: { personId: { in: ids } } } }] });

export async function isWithThem(db: Db, w: Who, programmeId: string): Promise<boolean> {
  if (await isMember(db, w)) return true;
  const ids = await rowsOf(db, w);
  // With a login only the login itself counts: a tick on one's own page makes nobody the member.
  if (w.personId && (await membersAmong(db, ids)).size) return true;
  return ids.length > 0 && (await db.trip.count({ where: { programmeId, ...onIt(ids) } })) > 0;
}

/** The programmes of a day on whose way this login is; "all" for the member. */
export async function myWays(userId: string, day: string): Promise<ReadonlySet<string> | "all"> {
  if (await isMember(prisma, { userId })) return "all";
  const ids = await rowsOf(prisma, { userId });
  if (!ids.length) return new Set();
  const { start, end } = istDayRange(day);
  return new Set((await prisma.trip.findMany({ where: { programme: { startsAt: { gte: start, lt: end } }, ...onIt(ids) }, select: { programmeId: true } })).map((t) => t.programmeId));
}
export const isMine = (mine: ReadonlySet<string> | "all" | undefined, programmeId: string) => mine === "all" || !!mine?.has(programmeId);
