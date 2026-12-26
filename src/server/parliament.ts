import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { ASSEMBLY, PARLIAMENT } from "@/lib/kinds";
import { addDaysKey, istDateKey, istDayRange } from "@/lib/time";
import { ASSEMBLY as HOUSE, PARLIAMENT as SPOT } from "@/lib/where-region";
import type { Found } from "@/server/places";

// Parliament days (owner, 26 Dec 2026): programmes of the type "parliament" on the schedule. A day
// marked by hand before that still counts until somebody takes it off.

type Db = Pick<Prisma.TransactionClient, "programme" | "delhiDay">;

/** A Parliament programme that is on the schedule. */
export const SITTING = { kind: PARLIAMENT, status: { in: ["planned", "attended"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };

/** The place of a Parliament programme when nobody typed another one. */
export const parliamentPlace = (t: Dictionary): Found => ({ name: t.where.parliamentPlace, latitude: SPOT.lat, longitude: SPOT.lng, googlePlaceId: null, address: null });

/** The same for the legislative assembly in Thiruvananthapuram. */
export const assemblyPlace = (t: Dictionary): Found => ({ name: t.where.assemblyPlace, latitude: HOUSE.lat, longitude: HOUSE.lng, googlePlaceId: null, address: null });
export const housePlace = (t: Dictionary, kind: string) => (kind === ASSEMBLY ? assemblyPlace(t) : parliamentPlace(t));

/**
 * Is the member in a sitting for which the office chose that no messages come? Those to the member
 * wait until it is over, or until "left" is said, there or on the way to a later programme; the office gets its own as always.
 */
export const memberInSitting = async (db: Pick<Prisma.TransactionClient, "programme">, now: Date): Promise<boolean> => {
  const sitting = await db.programme.findFirst({ where: { ...SITTING, kind: { in: [PARLIAMENT, ASSEMBLY] }, quiet: true, startsAt: { lte: now }, endsAt: { gt: now }, AND: [{ OR: [{ overAt: null }, { overAt: { gt: now } }] }] }, orderBy: { startsAt: "desc" }, select: { startsAt: true } });
  if (!sitting) return false;
  return !(await db.programme.findFirst({ where: { status: { in: ["planned", "attended"] }, OR: SITTING.OR, startsAt: { gt: sitting.startsAt, lt: istDayRange(istDateKey(now)).end }, trip: { is: { OR: [{ departedAt: { not: null } }, { arrivedAt: { not: null } }] } } }, select: { id: true } }));
};

/** Which of these days (IST) are spent in Parliament. */
export async function sittingDays(db: Db, from: string, to = from): Promise<Set<string>> {
  const [marks, rows] = await Promise.all([
    db.delhiDay.findMany({ where: { day: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } }, select: { day: true } }),
    db.programme.findMany({ where: { ...SITTING, startsAt: { gte: istDayRange(from).start, lt: istDayRange(addDaysKey(to, 1)).start } }, select: { startsAt: true } }),
  ]);
  return new Set([...marks.map((m) => m.day.toISOString().slice(0, 10)), ...rows.map((r) => istDateKey(r.startsAt))]);
}
