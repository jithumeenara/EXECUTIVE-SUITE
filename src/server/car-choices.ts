import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import type { CarForm } from "@/lib/car-form";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { istDateKey, istDayRange } from "@/lib/time";
import { inDelhi } from "@/lib/day-states";
import { audit } from "@/server/audit";
import type { Point } from "@/lib/travel-estimate";
import { carsNow, homePoint, lockCars, usualCar } from "@/server/day-cars";
import { liveProgramme, lockedProgramme } from "@/server/trip-marks";
import { baseRegion, dayStates } from "@/server/where";

// Another car or driver than the usual one (UPDATE9, A): what the sheet shows, and one choice saved. Which
// choice counts where: src/lib/day-cars.ts; `settleCars` writes it on the trips after every save.

type Tx = Prisma.TransactionClient;
/** The whole day, from a programme on, or that programme alone. */
export type CarScope = { day: string } | { programmeId: string; onlyHere: boolean };

/** The newest choice that has to do with this day: posted with the form, so that nobody overwrites an unseen one. */
async function newestOf(db: Tx, day: string, programmeId: string | null) {
  const { start, end } = istDayRange(day);
  return db.carChoice.findFirst({ where: { OR: [{ onlyHere: false, fromAt: { lt: end }, untilAt: { gt: start } }, ...(programmeId ? [{ programmeId, onlyHere: true }] : [])] }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
}

export interface CarSheetData {
  /** The day it is for. */
  day: string;
  /** Null: for the day. */
  programmeId: string | null;
  /** Only that programme can be chosen: a private one, or a day that is over. */
  alone: boolean;
  away: boolean;
  version: string;
  now: { kind: "list" | "other" | "none"; driverId: string | null; vehicleId: string | null; words: string | null };
  /** One is in force here: "as usual" can be said. */
  chosen: boolean;
  /** A stand-in goes on until this day; it can be stopped. */
  standIn: { id: string; until: string } | null;
  usual: { driver: string | null; vehicle: string | null } | null;
  drivers: { id: string; name: string }[];
  vehicles: { id: string; name: string; driverId: string | null }[];
}

/** What the car sheet shows, for a day or for one programme. */
export async function carSheet(at: { day: string } | { programmeId: string }, now: Date): Promise<CarSheetData | null> {
  const programmeId = "programmeId" in at ? at.programmeId : null;
  const p = programmeId ? await prisma.programme.findUnique({ where: { id: programmeId }, select: { startsAt: true, kind: true, trip: { select: { driverId: true, vehicleId: true, carChoiceId: true, rideLegId: true } } } }) : null;
  if (programmeId && !p) return null;
  const day = "day" in at ? at.day : istDateKey(p!.startsAt);
  const old = day < istDateKey(now);
  if (old && !programmeId) return null;
  const side = old ? null : await sideOf(prisma, day, programmeId, now, await homePoint());
  const is = p ? p.trip : side!.car;
  const [newest, choice, usual, drivers, vehicles, states] = await Promise.all([
    newestOf(prisma, day, programmeId),
    is?.carChoiceId ? prisma.carChoice.findUnique({ where: { id: is.carChoiceId } }) : null,
    usualCar(),
    prisma.person.findMany({ where: { OR: [{ active: true, deletedAt: null, role: "driver" }, ...(is?.driverId ? [{ id: is.driverId }] : [])] }, select: { id: true, name: true, base: { select: { label: true, place: { select: { name: true, address: true, latitude: true, longitude: true } } } } }, orderBy: { name: "asc" } }),
    prisma.vehicle.findMany({ where: { OR: [{ active: true }, ...(is?.vehicleId ? [{ id: is.vehicleId }] : [])] }, select: { id: true, name: true, defaultDriverId: true }, orderBy: { name: "asc" } }),
    dayStates(day, day),
  ]);
  // On a day in Delhi the drivers of the office there come first.
  const delhi = inDelhi(states.get(day));
  const there = (x: (typeof drivers)[number]) => (delhi && x.base && baseRegion(x.base)?.state === "DL" ? 0 : 1);
  const away = side?.away ?? false;
  const kind = choice?.kind === "other" || choice?.kind === "none" ? choice.kind : "list";
  const long = choice && !choice.onlyHere && choice.untilAt.getTime() - choice.fromAt.getTime() > 86_400_000 ? choice : null;
  const name = (list: { id: string; name: string }[], id: string | null) => list.find((x) => x.id === id)?.name ?? null;
  return {
    day,
    programmeId,
    alone: old || p?.kind === "private",
    away,
    version: newest?.id ?? "",
    now: { kind, driverId: is?.driverId ?? null, vehicleId: is?.vehicleId ?? null, words: choice?.words ?? null },
    chosen: !!choice && choice.kind !== "usual",
    standIn: long && { id: long.id, until: istDateKey(new Date(long.untilAt.getTime() - 1)) },
    usual: away || (!usual.driverId && !usual.vehicleId) ? null : { driver: name(drivers, usual.driverId), vehicle: name(vehicles, usual.vehicleId) },
    drivers: drivers.sort((a, b) => there(a) - there(b)).map(({ id, name }) => ({ id, name })),
    vehicles: vehicles.map((v) => ({ id: v.id, name: v.name, driverId: v.defaultDriverId })),
  };
}

/** At home or away: at that programme, or at the first drive of the day that has not begun. */
async function sideOf(db: Tx, day: string, programmeId: string | null, now: Date, home: Point | null) {
  const { start, end } = istDayRange(day);
  const none = { id: "day", day, at: new Date(start.getTime() + 12 * 3_600_000), private: false, point: null };
  const { rows, wanted } = await carsNow(db, now, home, programmeId ? [] : [none]);
  const mine = rows.filter((r) => r.startsAt >= start && r.startsAt < end && r.kind !== "private").sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const first = programmeId ?? mine.find((r) => r.startsAt > now && !r.trip?.departedAt && !r.trip?.arrivedAt)?.id ?? mine.at(-1)?.id ?? "day";
  const car = wanted.get(first);
  return { away: car?.away ?? false, car: car ?? null };
}

/** One choice. The newest one the sheet showed is posted, so a stale one or a second tap changes nothing. */
export async function saveCarIn(tx: Tx, user: CurrentUser, scope: CarScope, v: CarForm, until: string | null, version: string, now: Date, /** Read before the transaction: it needs a connection of its own. */ home: Point | null): Promise<ActionResult> {
  const today = istDateKey(now);
  const programmeId = "programmeId" in scope ? scope.programmeId : null;
  // This lock before the programme, as `settleCars` does.
  await lockCars(tx);
  const p = programmeId ? await lockedProgramme(tx, programmeId) : null;
  if (programmeId && !p) return refuse("gone");
  if (p && !liveProgramme(p)) return refuse("tripNotLive");
  const day = "day" in scope ? scope.day : istDateKey(p!.startsAt);
  const old = day < today;
  const onlyHere = "programmeId" in scope && (scope.onlyHere || old || p!.kind === "private");
  if (old && !p) return refuse("dayOver");

  if (v.driverId) {
    const [d] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT "active" AND "deletedAt" IS NULL AND "role" = 'driver' AS "ok" FROM "people" WHERE "id" = ${v.driverId}::uuid FOR SHARE`;
    if (!d?.ok) return refuse("tripChoiceGone");
  }
  if (v.vehicleId) {
    const [c] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT "active" AS "ok" FROM "vehicles" WHERE "id" = ${v.vehicleId}::uuid FOR SHARE`;
    if (!c?.ok) return refuse("tripChoiceGone");
  }
  const side = old ? null : await sideOf(tx, day, programmeId, now, home);
  const away = side?.away ?? false;
  if (until && (away || p)) return refuse("invalid");
  const { start, end } = istDayRange(day);
  const row = { programmeId, fromAt: p ? p.startsAt : start, untilAt: until ? istDayRange(until).end : end, away, onlyHere, ...v };
  const newest = await newestOf(tx, day, programmeId);
  const same = newest && (["programmeId", "away", "onlyHere", "kind", "driverId", "vehicleId", "words"] as const).every((k) => newest[k] === row[k]) && +newest.fromAt === +row.fromAt && +newest.untilAt === +row.untilAt;
  if (same) return done("carSaved");
  if ((newest?.id ?? "") !== version) return refuse("stale");
  const trip = p && (await tx.trip.findUnique({ where: { programmeId: p.id }, select: { driverId: true, vehicleId: true } }));
  const made = await tx.carChoice.create({ data: { ...row, createdById: user.id }, select: { id: true } });
  // A day that is over is not worked out any more: what is put right there is written at once.
  if (old && p) {
    const car = v.kind === "usual" ? await usualCar(tx) : { driverId: v.driverId, vehicleId: v.vehicleId };
    const data = { ...car, carChoiceId: made.id, rideLegId: null, updatedById: user.id };
    await tx.trip.upsert({ where: { programmeId: p.id }, create: { programmeId: p.id, createdById: user.id, ...data }, update: { ...data, version: { increment: 1 } } });
  }
  const namesOf = async (c: { driverId: string | null; vehicleId: string | null }) =>
    (await Promise.all([c.driverId ? tx.person.findUnique({ where: { id: c.driverId }, select: { name: true } }) : null, c.vehicleId ? tx.vehicle.findUnique({ where: { id: c.vehicleId }, select: { name: true } }) : null])).flatMap((x) => (x ? [x.name] : [])).join(", ");
  const what = v.words ?? ((await namesOf(v)) || (v.kind === "none" ? "no car from us" : "as usual"));
  const hidden = p?.kind === "private";
  const was = hidden || !(side?.car ?? trip) ? null : (await namesOf((side?.car ?? trip)!)) || null;
  await audit(tx, actorOf(user), "app", {
    action: "trip.car",
    entityType: p ? "programme" : "day",
    entityId: p ? p.id : day,
    summary: `Car ${p ? (onlyHere ? `of ${p.title} only` : `from ${p.title} on`) : until ? `from ${day} until ${until}` : `on ${day}`}: ${hidden ? "changed" : what}`,
    before: { car: was },
    after: { car: !hidden && (v.kind === "list" || v.kind === "other") ? what : null, ...(until ? { until } : {}) },
  });
  return done("carSaved");
}

/** A stand-in is over from this day on. */
export async function stopCarIn(tx: Tx, user: CurrentUser, id: string, day: string, now: Date): Promise<ActionResult> {
  if (day < istDateKey(now)) return refuse("dayOver");
  await lockCars(tx);
  const c = await tx.carChoice.findUnique({ where: { id } });
  if (!c || c.onlyHere || c.away) return refuse("gone");
  const { start } = istDayRange(day);
  if (c.untilAt <= start) return done("carSaved");
  // Stopped on its first day it never counted: a moment is left, the row stays for the history.
  await tx.carChoice.update({ where: { id }, data: { untilAt: new Date(Math.max(start.getTime(), c.fromAt.getTime() + 1)) } });
  await audit(tx, actorOf(user), "app", { action: "trip.carStop", entityType: "day", entityId: day, summary: `The stand-in car ends on ${day}`, before: { until: istDateKey(new Date(c.untilAt.getTime() - 1)) }, after: { until: day } });
  return done("carSaved");
}
