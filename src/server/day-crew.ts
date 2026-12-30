import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { CAR, carView } from "@/lib/car-words";
import { carried, namesOfDay } from "@/lib/crew-rules";
import { prisma } from "@/lib/db";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { istDateKey, istDayRange } from "@/lib/time";
import { audit } from "@/server/audit";
import { membersAmong } from "@/server/member-people";

// Who goes along carries on through the day (DECISIONS 34). They are written on each trip, so every page,
// alert and message goes on reading the trip itself. Never past the day, never on a trip that has left or a
// programme that is over, and never changing a programme's times. A private programme neither gives nor
// takes: who goes there is always chosen by a person, because the people on a trip get its messages.
// The car and its driver come from src/server/day-cars.ts.

type Tx = Prisma.TransactionClient;
const LIVE = { kind: { not: "private" }, status: { notIn: ["cancelled", "postponed"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };
const TRIP = { select: { id: true, departedAt: true, people: { select: { personId: true } } } } as const;
const idsOf = (t: { people: { personId: string }[] }) => t.people.map((x) => x.personId);

/** The programmes later that day take over who was changed here. Says how many were changed. */
export async function carryCrew(tx: Tx, by: CurrentUser, p: { id: string; title: string; kind: string; startsAt: Date }, was: string[], now: string[]): Promise<number> {
  if (p.kind === "private") return 0;
  const { end } = istDayRange(istDateKey(p.startsAt));
  const later = await tx.programme.findMany({ where: { id: { not: p.id }, startsAt: { gt: p.startsAt, lt: end }, endsAt: { gt: new Date() }, ...LIVE }, orderBy: [{ startsAt: "asc" }, { id: "asc" }], select: { id: true } });
  let changed = 0;
  for (const { id } of later) {
    // Locked one after the other in the day's order, then read: somebody may be changing it now.
    await tx.$queryRaw`SELECT 1 FROM "programmes" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const q = await tx.programme.findUnique({ where: { id }, select: { title: true, kind: true, trip: TRIP } });
    if (!q || q.kind === "private" || q.trip?.departedAt) continue;
    const old = q.trip ? idsOf(q.trip) : null;
    const next = carried(old, was, now);
    if (!next) continue;
    await writePeople(tx, by.id, id, next);
    await audit(tx, actorOf(by), "app", { action: "trip.carry", entityType: "programme", entityId: id, summary: `Travel of ${q.title} follows ${p.title}`, before: { people: old ?? [] }, after: { people: next } });
    changed++;
  }
  return changed;
}

/** A programme that has just come on the day takes those of the one before it, else of the one after it. */
export async function inheritCrew(tx: Tx, by: CurrentUser, p: { id: string; title: string; kind: string; startsAt: Date }): Promise<void> {
  if (p.kind === "private") return;
  if (await tx.trip.findUnique({ where: { programmeId: p.id }, select: { id: true } })) return;
  const { start, end } = istDayRange(istDateKey(p.startsAt));
  const near = (startsAt: object, order: "asc" | "desc") => tx.programme.findFirst({ where: { id: { not: p.id }, startsAt, ...LIVE }, orderBy: [{ startsAt: order }, { id: order }], select: { title: true, trip: TRIP } });
  const from = (await near({ gte: start, lte: p.startsAt }, "desc")) ?? (await near({ gt: p.startsAt, lt: end }, "asc"));
  if (!from?.trip) return;
  // Whoever was switched off meanwhile is not taken over.
  const ids = idsOf(from.trip);
  if (!ids.length) return;
  await tx.$queryRaw`SELECT 1 FROM "people" WHERE "id" = ANY(${ids}::uuid[]) ORDER BY "id" FOR SHARE`;
  const on = new Set((await tx.person.findMany({ where: { id: { in: ids }, active: true }, select: { id: true } })).map((x) => x.id));
  const next = ids.filter((x) => on.has(x));
  if (!next.length) return;
  await writePeople(tx, by.id, p.id, next);
  await audit(tx, actorOf(by), "app", { action: "trip.carry", entityType: "programme", entityId: p.id, summary: `Travel of ${p.title} follows ${from.title}`, after: { people: next } });
}

/** These go along, and nobody else. The caller holds the lock on the programme (or has just made it). */
export async function writePeople(tx: Tx, userId: string, programmeId: string, chosen: readonly string[]) {
  // The member is not somebody who goes along.
  const self = await membersAmong(tx, chosen);
  const people = chosen.filter((x) => !self.has(x));
  const { id } = await tx.trip.upsert({ where: { programmeId }, create: { programmeId, createdById: userId, updatedById: userId }, update: { updatedById: userId, version: { increment: 1 } }, select: { id: true } });
  await tx.tripPerson.deleteMany({ where: { tripId: id, personId: { notIn: [...people] } } });
  if (people.length) await tx.tripPerson.createMany({ data: people.map((personId) => ({ tripId: id, personId })), skipDuplicates: true });
}

/**
 * "Who is along today": people, drivers and vehicles of the day's trips, and the programme from which a
 * change of those going along counts (the one on now or next). A private programme says nothing.
 * Null: no programme to go to.
 */
export async function crewOfDay(day: string, now: Date) {
  const { start, end } = istDayRange(day);
  const rows = await prisma.programme.findMany({
    where: { startsAt: { gte: start, lt: end }, ...LIVE },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    select: { id: true, endsAt: true, trip: { select: { ...CAR, people: { orderBy: { createdAt: "asc" }, select: { personId: true, person: { select: { name: true } } } } } } },
  });
  if (!rows.length) return null;
  const self = await membersAmong(prisma, rows.flatMap((r) => r.trip?.people.map((x) => x.personId) ?? []));
  const at = rows.find((r) => r.endsAt > now) ?? rows[rows.length - 1];
  const cars = rows.map((r) => ({ id: r.id, private: false, car: carView(r.trip, r.id) }));
  const names = namesOfDay(rows.flatMap((r, i) => (r.trip ? [cars[i].car, ...(cars[i].car.there ? [cars[i].car.there!] : [])].map((c) => ({ driver: c.driver, vehicle: c.car, people: r.trip!.people.filter((x) => !self.has(x.personId)).map((x) => x.person.name) })) : [])));
  return { programmeId: at.id, over: at.endsAt <= now, cars, ...names };
}
