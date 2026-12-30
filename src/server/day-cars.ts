import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import type { Point } from "@/lib/travel-estimate";
import { carsOf, fetchedFromHome, NO_CAR, sameCar, type CarChoice, type CarStop, type ChoiceKind, type RideLeg, type TripCar } from "@/lib/day-cars";
import { legFrom, legTo } from "@/lib/journey-rules";
import { dueAt } from "@/lib/programme-rules";
import { istDateKey, istDayRange } from "@/lib/time";
import { pointOf } from "@/server/day-ways";
import { getBases } from "@/server/stays";
import { LEG_ON } from "@/server/where";

// The car and driver of every coming trip, written down from the rule (src/lib/day-cars.ts; UPDATE9, A).
// The one place that writes trips.driverId, vehicleId, carChoiceId and rideLegId: after a change
// (`guardedCars`) and by the worker each minute. A choice or a ticket has its own line in the history.

const SPOT = { select: { latitude: true, longitude: true } } as const;
/** No stay is longer: a flight or train before that says nothing any more. */
const LOOK_DAYS = 45;
const LIVE = { status: { in: ["planned", "attended"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };
const RIDE = {
  id: true, mode: true, fromText: true, toText: true, fromPlace: SPOT, toPlace: SPOT, departsAt: true, arrivesAt: true, rideState: true, rideWhole: true, rideVehicle: true, pickupPersonId: true, pickupName: true,
  trip: { select: { programmeId: true, programme: { select: { kind: true } } } }, cancelledFor: { select: { kind: true } },
} as const;

type Db = Prisma.TransactionClient;
const rideLegs = async (db: Db, since: Date): Promise<RideLeg[]> =>
  (await db.tripLeg.findMany({ where: { AND: [LEG_ON, { mode: { in: ["flight", "train"] }, departsAt: { gte: since } }] }, select: RIDE, orderBy: { departsAt: "asc" } })).map((l) => ({
    id: l.id,
    departsAt: l.departsAt,
    arrivesAt: l.arrivesAt,
    from: legFrom(l),
    to: legTo(l),
    fromText: l.fromText,
    toText: l.toText,
    secret: l.trip?.programme.kind === "private" || l.cancelledFor?.kind === "private",
    programmeId: l.trip?.programmeId ?? null,
    ride: { given: l.rideState !== "no" && !!(l.pickupPersonId || l.pickupName || l.rideVehicle), whole: l.rideWhole, personId: l.pickupPersonId },
  }));

/** Where the days usually start; while that place is not on the map, the first home or office that is. */
export async function homePoint(): Promise<Point | null> {
  const b = await getBases();
  return pointOf(b?.usual.base?.place) ?? b?.list.map((x) => pointOf(x.place)).find((x) => x) ?? null;
}

/** The usual car: the one marked, else the only one in use; with the driver who usually drives it. */
export async function usualCar(db: Db = prisma): Promise<{ vehicleId: string | null; driverId: string | null }> {
  const cars = await db.vehicle.findMany({ where: { active: true }, select: { id: true, usual: true, defaultDriverId: true } });
  const car = cars.find((v) => v.usual) ?? (cars.length === 1 ? cars[0] : null);
  return { vehicleId: car?.id ?? null, driverId: car?.defaultDriverId ?? null };
}

/** `extra`: a day that has no programme yet, to know where it would start from. */
export async function carsNow(db: Db, now: Date, home: Point | null, extra: CarStop[] = []) {
  const today = istDayRange(istDateKey(now)).start;
  const since = new Date(today.getTime() - LOOK_DAYS * 86_400_000);
  const [rows, legs, choices, usual] = await Promise.all([
    db.programme.findMany({
      where: { ...LIVE, startsAt: { gte: since } },
      select: { id: true, kind: true, startsAt: true, reachAt: true, place: SPOT, trip: { select: { id: true, driverId: true, vehicleId: true, carChoiceId: true, rideLegId: true, departedAt: true, arrivedAt: true } } },
      // The order everybody locks in.
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    }),
    rideLegs(db, since),
    db.carChoice.findMany({ where: { OR: [{ untilAt: { gt: today } }, { onlyHere: true, programme: { startsAt: { gte: today } } }] } }),
    usualCar(db),
  ]);
  const people = [...choices.map((c) => c.driverId), ...legs.map((l) => l.ride.personId), usual.driverId].filter((x): x is string => !!x);
  const cars = choices.flatMap((c) => (c.vehicleId ? [c.vehicleId] : []));
  const [on, driving] = await Promise.all([
    db.person.findMany({ where: { id: { in: people }, active: true, deletedAt: null }, select: { id: true } }),
    db.vehicle.findMany({ where: { id: { in: [...cars, ...(usual.vehicleId ? [usual.vehicleId] : [])] }, active: true }, select: { id: true } }),
  ]);
  const [drivers, vehicles] = [new Set(on.map((p) => p.id)), new Set(driving.map((v) => v.id))];
  const wanted = carsOf({
    stops: [...extra, ...rows.map((r) => ({ id: r.id, day: istDateKey(r.startsAt), at: dueAt(r), private: r.kind === "private", point: pointOf(r.place) }))],
    legs,
    choices: choices.map((c): CarChoice => ({ ...c, kind: c.kind as ChoiceKind })),
    usual,
    home,
    ok: { driver: (id) => drivers.has(id), vehicle: (id) => vehicles.has(id) },
  });
  const only = new Set(choices.filter((c) => c.onlyHere).map((c) => c.id));
  return { rows, wanted, only, today, choices };
}

export const lockCars = (tx: Db) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('settle-cars'))`;

/** Writes what the rule says on the trips still ahead. How many were changed. */
export async function settleCars(now = new Date()): Promise<number> {
  // Before the lock: whoever waits for it holds one connection only.
  const home = await homePoint();
  return prisma.$transaction(
    async (tx) => {
      // One at a time, and read only once it is this one's turn: nobody writes from an older picture.
      await lockCars(tx);
      const { rows, wanted, only, today, choices } = await carsNow(tx, now, home);
      const at = new Map(choices.map((c) => [c.id, c.programmeId]));
      const todo: { r: (typeof rows)[number]; to: TripCar; begun: boolean }[] = [];
      for (const r of rows) {
        if (r.startsAt < today) continue;
        const { driverId, vehicleId, carChoiceId, rideLegId } = wanted.get(r.id) ?? NO_CAR;
        const to: TripCar = { driverId, vehicleId, carChoiceId, rideLegId };
        const is: TripCar = r.trip ?? NO_CAR;
        if (sameCar(is, to)) continue;
        // Begun: only a new choice for this very programme still changes it, once; late and not left yet, also
        // one made here for the rest of the day.
        const marked = !!r.trip?.departedAt || !!r.trip?.arrivedAt;
        const begun = marked || dueAt(r) <= now;
        const c = to.carChoiceId;
        if (begun && !(c && c !== is.carChoiceId && (only.has(c) || (!marked && at.get(c) === r.id)))) continue;
        todo.push({ r, to, begun });
      }
      if (!todo.length) return 0;
      // The programmes first, in the order everybody locks in, then their trips.
      await tx.$queryRaw`SELECT "id" FROM "programmes" WHERE "id" = ANY(${todo.map(({ r }) => r.id)}::uuid[]) ORDER BY "startsAt", "id" FOR KEY SHARE`;
      let changed = 0;
      for (const { r, to, begun } of todo) {
        if (!r.trip) changed += (await tx.trip.createMany({ data: [{ programmeId: r.id, ...to }], skipDuplicates: true })).count;
        else changed += (await tx.trip.updateMany({ where: { id: r.trip.id, ...(begun ? {} : { departedAt: null, arrivedAt: null }) }, data: to })).count;
      }
      return changed;
    },
    { timeout: 20_000 },
  );
}

/** The flights and trains that bring them home, with the car from home that fetches them there ("Rajan · Innova"). */
export const carsAtHome = async (ids: readonly string[], now = new Date()): Promise<Map<string, string>> => new Map([...(await homeCarsOf(ids, now))].map(([id, c]) => [id, c.who]));

/** The same with the driver, whose shared location counts from then on. */
export async function homeCarsOf(ids: readonly string[], now: Date): Promise<Map<string, { who: string; driverId: string | null }>> {
  const out = new Map<string, { who: string; driverId: string | null }>();
  if (!ids.length) return out;
  const [legs, home] = await Promise.all([rideLegs(prisma, new Date(now.getTime() - LOOK_DAYS * 86_400_000)), homePoint()]);
  const back = legs.filter((l) => ids.includes(l.id) && fetchedFromHome(legs, l.id, home));
  if (!back.length) return out;
  // As for a programme just after they are there.
  const at = (l: RideLeg) => new Date(l.arrivesAt.getTime() + 60_000);
  const { wanted } = await carsNow(prisma, now, home, back.map((l) => ({ id: `leg:${l.id}`, day: istDateKey(at(l)), at: at(l), private: false, point: null })));
  const cars = back.flatMap((l) => {
    const c = wanted.get(`leg:${l.id}`);
    return c && !c.away ? [{ id: l.id, c }] : [];
  });
  const pick = (k: "driverId" | "vehicleId" | "carChoiceId") => cars.flatMap(({ c }) => c[k] ?? []);
  const [people, vehicles, choices] = await Promise.all([
    prisma.person.findMany({ where: { id: { in: pick("driverId") } }, select: { id: true, name: true } }),
    prisma.vehicle.findMany({ where: { id: { in: pick("vehicleId") } }, select: { id: true, name: true } }),
    prisma.carChoice.findMany({ where: { id: { in: pick("carChoiceId") } }, select: { id: true, words: true } }),
  ]);
  for (const { id, c } of cars) {
    const who = [people.find((p) => p.id === c.driverId)?.name, vehicles.find((v) => v.id === c.vehicleId)?.name ?? choices.find((x) => x.id === c.carChoiceId)?.words].filter(Boolean).join(" · ");
    if (who) out.set(id, { who, driverId: c.driverId });
  }
  return out;
}
