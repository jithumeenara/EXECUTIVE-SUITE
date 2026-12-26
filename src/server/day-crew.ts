import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { carried, leavesCar, namesOfDay, noCrew, withoutCar, type Crew } from "@/lib/crew-rules";
import { prisma } from "@/lib/db";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { istDateKey, istDayRange } from "@/lib/time";
import { audit } from "@/server/audit";

// Driver, vehicle and people going along carry on through the day (DECISIONS 34). They are written on
// each trip, so every page, alert and message goes on reading the trip itself. Never past the day,
// never on a trip that has left or a programme that is over, and never changing a programme's times.
// A private programme neither gives nor takes: who goes there is always chosen by a person, because
// the people on a trip get its messages.

type Tx = Prisma.TransactionClient;
const LIVE = { kind: { not: "private" }, status: { notIn: ["cancelled", "postponed"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };
const TRIP = { select: { id: true, driverId: true, vehicleId: true, departedAt: true, people: { select: { personId: true } }, legs: { select: { mode: true } } } } as const;
const crewOf = (t: { driverId: string | null; vehicleId: string | null; people: { personId: string }[] }): Crew => ({ driverId: t.driverId, vehicleId: t.vehicleId, people: t.people.map((x) => x.personId) });

/** The programmes later that day take over what was changed here. Says how many were changed. */
export async function carryCrew(tx: Tx, by: CurrentUser, p: { id: string; title: string; kind: string; startsAt: Date }, was: Crew, now: Crew): Promise<number> {
  if (p.kind === "private") return 0;
  const { end } = istDayRange(istDateKey(p.startsAt));
  const later = await tx.programme.findMany({ where: { id: { not: p.id }, startsAt: { gt: p.startsAt, lt: end }, endsAt: { gt: new Date() }, ...LIVE }, orderBy: [{ startsAt: "asc" }, { id: "asc" }], select: { id: true } });
  let changed = 0;
  // Past a flight or a train the day goes on in another place: driver and vehicle end there.
  let away = leavesCar((await tx.trip.findUnique({ where: { programmeId: p.id }, select: { legs: { select: { mode: true } } } }))?.legs ?? []);
  for (const { id } of later) {
    // Locked one after the other in the day's order, then read: somebody may be changing it now.
    await tx.$queryRaw`SELECT 1 FROM "programmes" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const q = await tx.programme.findUnique({ where: { id }, select: { title: true, kind: true, trip: TRIP } });
    if (!q) continue;
    const past = away;
    away ||= leavesCar(q.trip?.legs ?? []);
    if (q.kind === "private" || q.trip?.departedAt) continue;
    const old = q.trip ? crewOf(q.trip) : null;
    const next = past ? carried(old, withoutCar(was), withoutCar(now)) : carried(old, was, now);
    if (!next) continue;
    await writeCrew(tx, by.id, id, q.trip?.id ?? null, next);
    await audit(tx, actorOf(by), "app", { action: "trip.carry", entityType: "programme", entityId: id, summary: `Travel of ${q.title} follows ${p.title}`, before: old ? { ...old } : {}, after: { ...next } });
    changed++;
  }
  return changed;
}

/** A programme that has just come on the day takes the crew of the one before it, else of the one after it. */
export async function inheritCrew(tx: Tx, by: CurrentUser, p: { id: string; title: string; kind: string; startsAt: Date }): Promise<void> {
  if (p.kind === "private") return;
  if (await tx.trip.findUnique({ where: { programmeId: p.id }, select: { id: true } })) return;
  const { start, end } = istDayRange(istDateKey(p.startsAt));
  const near = (startsAt: object, order: "asc" | "desc") => tx.programme.findFirst({ where: { id: { not: p.id }, startsAt, ...LIVE }, orderBy: [{ startsAt: order }, { id: order }], select: { title: true, trip: TRIP } });
  const before = await near({ gte: start, lte: p.startsAt }, "desc");
  const from = before ?? (await near({ gt: p.startsAt, lt: end }, "asc"));
  if (!from?.trip) return;
  const crew = before && leavesCar(from.trip.legs) ? withoutCar(crewOf(from.trip)) : crewOf(from.trip);
  // Whoever or whatever was switched off meanwhile is not taken over.
  const ids = [...crew.people, ...(crew.driverId ? [crew.driverId] : [])];
  if (ids.length) await tx.$queryRaw`SELECT 1 FROM "people" WHERE "id" = ANY(${ids}::uuid[]) ORDER BY "id" FOR SHARE`;
  const on = new Set((await tx.person.findMany({ where: { id: { in: ids }, active: true }, select: { id: true } })).map((x) => x.id));
  const car = crew.vehicleId ? await tx.vehicle.findFirst({ where: { id: crew.vehicleId, active: true }, select: { id: true } }) : null;
  const next: Crew = { driverId: crew.driverId && on.has(crew.driverId) ? crew.driverId : null, vehicleId: car?.id ?? null, people: crew.people.filter((x) => on.has(x)) };
  if (noCrew(next)) return;
  await writeCrew(tx, by.id, p.id, null, next);
  await audit(tx, actorOf(by), "app", { action: "trip.carry", entityType: "programme", entityId: p.id, summary: `Travel of ${p.title} follows ${from.title}`, after: { ...next } });
}

async function writeCrew(tx: Tx, userId: string, programmeId: string, tripId: string | null, c: Crew) {
  const data = { driverId: c.driverId, vehicleId: c.vehicleId, updatedById: userId };
  if (!tripId) {
    await tx.trip.create({ data: { ...data, programmeId, createdById: userId, people: { create: c.people.map((personId) => ({ personId })) } } });
    return;
  }
  await tx.trip.update({ where: { id: tripId }, data: { ...data, version: { increment: 1 } } });
  await tx.tripPerson.deleteMany({ where: { tripId, personId: { notIn: c.people } } });
  await tx.tripPerson.createMany({ data: c.people.map((personId) => ({ tripId, personId })), skipDuplicates: true });
}

/**
 * "Who is along today": people, drivers and vehicles of the day's trips, and the programme whose
 * travel opens to change it (the one on now or next, else the last). A private programme says
 * nothing. Null: no programme to go to.
 */
export async function crewOfDay(day: string, now: Date) {
  const { start, end } = istDayRange(day);
  const rows = await prisma.programme.findMany({
    where: { startsAt: { gte: start, lt: end }, ...LIVE },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    select: { id: true, endsAt: true, trip: { select: { driver: { select: { name: true } }, vehicle: { select: { name: true } }, people: { orderBy: { createdAt: "asc" }, select: { person: { select: { name: true } } } } } } },
  });
  if (!rows.length) return null;
  const at = rows.find((r) => r.endsAt > now) ?? rows[rows.length - 1];
  return { programmeId: at.id, over: at.endsAt <= now, ...namesOfDay(rows.flatMap((r) => (r.trip ? [{ driver: r.trip.driver?.name ?? null, vehicle: r.trip.vehicle?.name ?? null, people: r.trip.people.map((x) => x.person.name) }] : []))) };
}
