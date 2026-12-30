import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import { beAtStation, byRailOrAir, goesOnWith, legFrom, legNow, legStep, legTo, leaveForStation, mayMarkLeg, newTimes, programmeFor, reachAfter, rideState, type LegState, type LegStep, type RideBy, type RideState } from "@/lib/journey-rules";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { dueAt } from "@/lib/programme-rules";
import type { RidePurpose } from "@/lib/ride-link";
import { pairKey, routePair } from "@/lib/road-route";
import { addDaysKey, istDateKey, istDayRange } from "@/lib/time";
import { estimateTravel, haversineKm, type Point } from "@/lib/travel-estimate";
import { freePosition } from "@/lib/trip-rules";
import { askLandedAgain, settleAlerts, type Doer } from "@/server/alert-settle";
import { audit } from "@/server/audit";
import { carsAtHome } from "@/server/day-cars";
import { pointOf } from "@/server/day-ways";
import { removeStoredFile } from "@/server/files";
import { askRoadsLater, keptRoads } from "@/server/road-routes";
import { startOf, stayOf } from "@/server/stays";
import { stationTimes } from "@/server/station-times";

// Flights and trains as things of their own (update 7): on the day's line with the road to the station and
// from the other one, got on and landed, a new time, called off, and the vehicle at the other end. One hangs
// on its programme's trip while there is one; without it, it stands alone and stays on its day.

type Tx = Prisma.TransactionClient;
const SCHEDULED = [{ invitation: null }, { invitation: "accepted" }];
const LIVE = { status: { in: ["planned", "attended"] }, OR: SCHEDULED };
/** One of a private programme is never shown on the day. */
const OPEN = { OR: [{ tripId: null, OR: [{ cancelledForId: null }, { cancelledFor: { kind: { not: "private" } } }] }, { trip: { programme: { kind: { not: "private" } } } }] };

/** Minutes and km by road between two points: Google's when they are kept, else the estimate. */
export async function roadOf(from: Point | null, to: Point | null): Promise<{ minutes: number; km: number | null } | null> {
  if (!from || !to) return null;
  const pair = routePair(from, to);
  const { roads, missing } = await keptRoads(prisma, [{ from, to }]);
  askRoadsLater(missing);
  const e = estimateTravel({ from, to, own: null, road: pair ? roads.get(pairKey(pair)) : null });
  return e ? { minutes: e.minutes, km: e.roadKm } : null;
}

const LEG = {
  id: true,
  mode: true,
  carrier: true,
  fromText: true,
  toText: true,
  fromPlace: { select: { latitude: true, longitude: true } },
  toPlace: { select: { latitude: true, longitude: true } },
  departsAt: true,
  arrivesAt: true,
  plannedDepartsAt: true,
  plannedArrivesAt: true,
  boardedAt: true,
  landedAt: true,
  cancelledAt: true,
  rideBy: true,
  rideState: true,
  rideWait: true,
  pickupPersonId: true,
  pickupName: true,
  pickupPerson: { select: { name: true } },
  trip: { select: { programmeId: true, programme: { select: { status: true } } } },
} as const;

export interface DayLeg {
  id: string;
  mode: string;
  carrier: string | null;
  from: string;
  to: string;
  departsAt: Date;
  arrivesAt: Date;
  /** The time on the ticket, when a new one was given. */
  was: Date | null;
  state: LegState;
  /** It leaves on this day (else it only arrives on it). */
  leavesToday: boolean;
  /** Its programme was cancelled or postponed. */
  forNothing: boolean;
  /** Before it: the road to the station; `beBy` when the road is not known. */
  before: { minutes: number | null; km: number | null; leaveBy: Date | null; beBy: Date } | null;
  /** After it: the vehicle there, and when they can be at the next programme. */
  after: { ride: RideState; driver: string | null; /** Back home and nothing arranged: the car from home fetches them. */ home: string | null; wait: string | null; minutes: number | null; reachAt: Date | null; late: boolean } | null;
}

/** The flights and trains (and other legs) that leave or arrive on this IST day, in time order. */
export async function legsOfDay(date: string, now: Date): Promise<DayLeg[]> {
  const { start, end } = istDayRange(date);
  const inDay = { gte: start, lt: end };
  const rows = await prisma.tripLeg.findMany({ where: { AND: [OPEN, { OR: [{ departsAt: inDay }, { arrivesAt: inDay }] }] }, select: LEG, orderBy: [{ departsAt: "asc" }, { id: "asc" }], take: 40 });
  if (!rows.length) return [];
  const lastEnd = new Date(Math.max(end.getTime(), ...rows.map((r) => istDayRange(istDateKey(r.arrivesAt)).end.getTime())));
  const [times, programmes, startStay] = await Promise.all([
    stationTimes(),
    prisma.programme.findMany({ where: { ...LIVE, startsAt: { gte: start, lt: lastEnd } }, select: { id: true, kind: true, startsAt: true, reachAt: true, endsAt: true, place: { select: { latitude: true, longitude: true } } }, orderBy: { startsAt: "asc" } }),
    startOf(date),
  ]);
  const on = rows.filter((r) => !r.cancelledAt);
  const homeCars = await carsAtHome(on.filter((l) => byRailOrAir(l.mode) && l.arrivesAt > now && l.rideState !== "no" && !l.pickupPerson && !l.pickupName).map((l) => l.id), now);
  return Promise.all(
    rows.map(async (l): Promise<DayLeg> => {
      const long = byRailOrAir(l.mode);
      const leavesToday = l.departsAt >= start;
      const from = legFrom(l);
      const to = legTo(l);
      const base = { id: l.id, mode: l.mode, carrier: l.carrier, from: l.fromText, to: l.toText, departsAt: l.departsAt, arrivesAt: l.arrivesAt, was: l.plannedDepartsAt ?? l.plannedArrivesAt, state: legNow(l, now), leavesToday, forNothing: !!l.trip && !["planned", "attended"].includes(l.trip.programme.status) };
      if (!long || l.cancelledAt) return { ...base, before: null, after: null };

      let before: DayLeg["before"] = null;
      const change = on.some((o) => o.id !== l.id && goesOnWith(o, l, programmes));
      if (leavesToday && !change) {
        const p = programmes.findLast((x) => x.startsAt < l.departsAt && x.endsAt <= l.departsAt);
        // After a private programme only the time to be at the station is said: the road would tell where it was.
        // Landed there the same day, with nothing on the schedule since: from that place, and not from home.
        const came = on.findLast((o) => o.id !== l.id && o.arrivesAt <= l.departsAt && o.arrivesAt >= start && (!p || o.arrivesAt > p.endsAt));
        const near = came && legTo(came);
        const since = came ? (near && from && haversineKm(near, from) > 5 ? near : null) : pointOf(startStay?.place);
        const road = p?.kind === "private" ? null : await roadOf(p && !came ? pointOf(p.place) : since, from);
        before = { minutes: road?.minutes ?? null, km: road?.km ?? null, leaveBy: leaveForStation(l, road?.minutes ?? null, times), beBy: beAtStation(l, times) };
      }
      let after: DayLeg["after"] = null;
      const goesOn = on.some((o) => o.id !== l.id && goesOnWith(l, o, programmes));
      if (!goesOn) {
        const day = istDateKey(l.arrivesAt);
        const p = programmes.find((x) => dueAt(x) > l.departsAt && x.endsAt > l.arrivesAt && istDateKey(x.startsAt) === day);
        let there = p ? (p.kind === "private" ? null : pointOf(p.place)) : null;
        if (!p) {
          const night = pointOf((await stayOf(day))?.place);
          if (night && to && haversineKm(night, to) < 150) there = night;
        }
        const road = await roadOf(to, there);
        const reachAt = road && p ? reachAfter(l, road.minutes) : null;
        const driver = l.pickupPerson?.name ?? l.pickupName;
        after = { ride: rideState({ state: l.rideState, driver, by: l.rideBy }), driver, home: homeCars.get(l.id) ?? null, wait: l.rideWait, minutes: road?.minutes ?? null, reachAt, late: !!reachAt && !!p && reachAt > dueAt(p) };
      }
      return { ...base, before, after };
    }),
  );
}

export interface LegPage {
  id: string;
  version: number;
  programme: { id: string; title: string | null; date: string; live: boolean } | null;
  /** The version of the programme's trip, for its forms; null when it stands alone. */
  mode: string;
  carrier: string | null;
  fromText: string;
  toText: string;
  departsAt: Date;
  arrivesAt: Date;
  plannedDepartsAt: Date | null;
  plannedArrivesAt: Date | null;
  boardedAt: Date | null;
  landedAt: Date | null;
  cancelledAt: Date | null;
  state: DayLeg["state"];
  step: LegStep | null;
  ticket: string | null;
  file: { name: string; type: string } | null;
  note: string | null;
  ride: {
    by: RideBy | null;
    state: RideState;
    stored: string;
    arranger: string | null;
    arrangerPhone: string | null;
    driverId: string | null;
    driver: string | null;
    driverPhone: string | null;
    vehicle: string | null;
    /** There is a photo of it. */
    photo: boolean;
    wait: string | null;
    whole: boolean;
  };
}

const PAGE = {
  ...LEG,
  version: true,
  ticketSealed: true,
  pickupPhoneSealed: true,
  note: true,
  fileName: true,
  fileType: true,
  fileKey: true,
  rideArranger: true,
  rideArrangerPhoneSealed: true,
  rideVehicle: true,
  ridePhotoKey: true,
  rideWhole: true,
  pickupPerson: { select: { name: true, phoneSealed: true } },
  trip: { select: { programme: { select: { id: true, title: true, kind: true, startsAt: true, status: true, invitation: true } } } },
  cancelledFor: { select: { id: true, title: true, kind: true, startsAt: true, status: true, invitation: true } },
} as const;
type PageRow = Prisma.TripLegGetPayload<{ select: typeof PAGE }>;

const toPage = (l: PageRow, now: Date): LegPage => {
  const p = l.trip?.programme ?? l.cancelledFor;
  const driver = l.pickupPerson?.name ?? l.pickupName;
  return {
    id: l.id,
    version: l.version,
    programme: p ? { id: p.id, title: p.kind === "private" ? null : p.title, date: istDateKey(p.startsAt), live: ["planned", "attended"].includes(p.status) && (p.invitation === null || p.invitation === "accepted") } : null,
    mode: l.mode,
    carrier: l.carrier,
    fromText: l.fromText,
    toText: l.toText,
    departsAt: l.departsAt,
    arrivesAt: l.arrivesAt,
    plannedDepartsAt: l.plannedDepartsAt,
    plannedArrivesAt: l.plannedArrivesAt,
    boardedAt: l.boardedAt,
    landedAt: l.landedAt,
    cancelledAt: l.cancelledAt,
    state: legNow(l, now),
    step: byRailOrAir(l.mode) ? legStep(l, now) : null,
    ticket: openField(l.ticketSealed, FIELD.ticket),
    file: l.fileKey ? { name: l.fileName ?? "ticket", type: l.fileType ?? "" } : null,
    note: l.note,
    ride: {
      by: (l.rideBy as RideBy | null) ?? null,
      state: rideState({ state: l.rideState, driver, by: l.rideBy }),
      stored: l.rideState,
      arranger: l.rideArranger,
      arrangerPhone: openField(l.rideArrangerPhoneSealed, FIELD.ridePhone),
      driverId: l.pickupPersonId,
      driver,
      driverPhone: l.pickupPerson ? openField(l.pickupPerson.phoneSealed, FIELD.personPhone) : openField(l.pickupPhoneSealed, FIELD.pickupPhone),
      vehicle: l.rideVehicle,
      photo: !!l.ridePhotoKey,
      wait: l.rideWait,
      whole: l.rideWhole,
    },
  };
};

export async function legPage(id: string, now: Date): Promise<LegPage | null> {
  const l = await prisma.tripLeg.findUnique({ where: { id }, select: PAGE });
  return l && toPage(l, now);
}

/** Every flight, train and other leg of these programmes, the ones called off too. */
export async function legsOfProgrammes(ids: string[], now: Date): Promise<(LegPage & { programmeId: string })[]> {
  const rows = await prisma.tripLeg.findMany({ where: { OR: [{ trip: { programmeId: { in: ids } } }, { cancelledForId: { in: ids } }] }, select: PAGE, orderBy: [{ departsAt: "asc" }, { position: "asc" }] });
  return rows.map((l) => ({ ...toPage(l, now), programmeId: (l.trip?.programme ?? l.cancelledFor)!.id }));
}

/**
 * The car to the station or airport while they are away (owner, 30 Dec 2026): the one that fetched them there and stays
 * with them. Null when they leave from home, or go on by the next flight.
 */
export async function carToStation(id: string): Promise<{ legId: string; driver: string | null; phone: string | null; vehicle: string | null; photo: boolean; state: "ready" | "none" } | null> {
  const l = await prisma.tripLeg.findUnique({ where: { id }, select: PAGE });
  if (!l || !byRailOrAir(l.mode) || l.cancelledAt) return null;
  const from = legFrom(l);
  const came = await prisma.tripLeg.findFirst({ where: { AND: [OPEN, { cancelledAt: null, mode: { in: ["flight", "train"] }, id: { not: id }, arrivesAt: { lte: l.departsAt, gt: new Date(l.departsAt.getTime() - 14 * 86_400_000) } }] }, orderBy: { arrivesAt: "desc" }, select: PAGE });
  if (!came || came.rideState === "no") return null;
  const at = legTo(came);
  // The same town, not only the same station: the flight there, the train back.
  if (at && from ? haversineKm(at, from) > 60 : came.toText.trim().toLowerCase() !== l.fromText.trim().toLowerCase()) return null;
  const between = await prisma.programme.findMany({ where: { ...LIVE, startsAt: { lt: l.departsAt }, endsAt: { gt: came.arrivesAt } }, select: { startsAt: true, endsAt: true }, take: 1 });
  if (goesOnWith(came, l, between)) return null;
  const r = toPage(came, new Date()).ride;
  return r.whole && r.driver ? { legId: came.id, driver: r.driver, phone: r.driverPhone, vehicle: r.vehicle, photo: r.photo, state: "ready" } : { legId: came.id, driver: null, phone: null, vehicle: null, photo: false, state: "none" };
}

/** Who has come for them: shown for so long after they are there. */
const RIDE_NOW = 90 * 60_000;
/** The driver there to call at once, on Today only; phones never go to Telegram. */
export async function rideNow(now: Date): Promise<{ id: string; name: string; phone: string | null; wait: string | null; vehicle: string | null } | null> {
  const l = await prisma.tripLeg.findFirst({ where: { AND: [OPEN, { cancelledAt: null, landedAt: { gt: new Date(now.getTime() - RIDE_NOW), lte: now } }, { OR: [{ pickupPersonId: { not: null } }, { pickupName: { not: null } }] }] }, orderBy: { landedAt: "desc" }, select: PAGE });
  if (!l) return null;
  const p = toPage(l, now);
  return { id: p.id, name: p.ride.driver!, phone: p.ride.driverPhone, wait: p.ride.wait, vehicle: p.ride.vehicle };
}

// ---- Changes ----

/** The row, locked; its programme's trip version goes up with it, so an open form of the trip is stale. */
export async function lockedLeg(tx: Tx, id: string) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "trip_legs" WHERE "id" = ${id}::uuid FOR UPDATE`;
  return row ? tx.tripLeg.findUniqueOrThrow({ where: { id }, include: { trip: { select: { id: true, programmeId: true } } } }) : null;
}
export type LockedLeg = NonNullable<Awaited<ReturnType<typeof lockedLeg>>>;
export const legName = (l: { mode: string; carrier: string | null; fromText: string; toText: string }) => `${l.mode}${l.carrier ? ` ${l.carrier}` : ""} ${l.fromText} → ${l.toText}`;
/** What the history hangs on: the programme it belongs to, else itself. */
export const legEntity = (l: { id: string; trip: { programmeId: string } | null; cancelledForId: string | null }) => {
  const p = l.trip?.programmeId ?? l.cancelledForId;
  return p ? { entityType: "programme" as const, entityId: p } : { entityType: "ticket" as const, entityId: l.id };
};
const bump = (tx: Tx, l: LockedLeg) => (l.trip ? tx.trip.update({ where: { id: l.trip.id }, data: { version: { increment: 1 } } }) : null);

/** "Got on" or "landed", from the page or from Telegram. A second tap changes nothing. */
export async function markLegIn(tx: Tx, d: Doer, id: string, step: LegStep, now: Date): Promise<ActionResult & { already?: boolean }> {
  const l = await lockedLeg(tx, id);
  if (!l) return refuse("gone");
  if (step === "boarded" ? l.boardedAt : l.landedAt) return { ok: true, already: true };
  const ok = mayMarkLeg(step, l, now);
  if (!ok.ok) return refuse(ok.say);
  await tx.tripLeg.update({ where: { id }, data: { [step === "boarded" ? "boardedAt" : "landedAt"]: now, version: { increment: 1 } } });
  await bump(tx, l);
  if (step === "landed") await settleAlerts(tx, { legId: id }, ["landedYet"], d, { type: "landed" });
  await audit(tx, d.actor, d.via, { action: step === "boarded" ? "ticket.boarded" : "ticket.landed", ...legEntity(l), summary: `${legName(l)}: ${step === "boarded" ? "got on" : "landed"}`, after: { at: now.toISOString() } });
  return { ok: true, say: step === "boarded" ? "legBoarded" : "legLanded" };
}

/** Takes the last mark back. */
export async function unmarkLegIn(tx: Tx, d: Doer, id: string, version: string): Promise<ActionResult> {
  const l = await lockedLeg(tx, id);
  if (!l) return refuse("gone");
  if (String(l.version) !== version) return refuse("stale");
  const what = l.landedAt ? "landedAt" : l.boardedAt ? "boardedAt" : null;
  if (!what) return done();
  await tx.tripLeg.update({ where: { id }, data: { [what]: null, version: { increment: 1 } } });
  await bump(tx, l);
  if (l.landedAt) await askLandedAgain(tx, l);
  await audit(tx, d.actor, d.via, { action: "ticket.undo", ...legEntity(l), summary: `${legName(l)}: ${what === "landedAt" ? "landed" : "got on"} taken back`, before: { at: l[what]!.toISOString() } });
  return done("undone");
}

/** It is late (or early): the new time once, and everything after it is worked out from it. */
export async function retimeLegIn(tx: Tx, d: Doer, id: string, version: string, departs: Date | null, arrives: Date | null): Promise<ActionResult> {
  const l = await lockedLeg(tx, id);
  if (!l) return refuse("gone");
  if (String(l.version) !== version) return refuse("stale");
  if (l.cancelledAt || l.landedAt) return refuse("legGone");
  const t = newTimes(l, departs, arrives);
  if (!t) return refuse("legTimesOrder", ["departs", "arrives"]);
  if (+t.departsAt === +l.departsAt && +t.arrivesAt === +l.arrivesAt) return done();
  const plan = { departs: l.plannedDepartsAt ?? l.departsAt, arrives: l.plannedArrivesAt ?? l.arrivesAt };
  // Back to the time on the ticket: it is on time again.
  const asPlanned = +plan.departs === +t.departsAt && +plan.arrives === +t.arrivesAt;
  await tx.tripLeg.update({ where: { id }, data: { ...t, plannedDepartsAt: asPlanned ? null : plan.departs, plannedArrivesAt: asPlanned ? null : plan.arrives, version: { increment: 1 } } });
  await bump(tx, l);
  await audit(tx, d.actor, d.via, {
    action: "ticket.time",
    ...legEntity(l),
    summary: `${legName(l)}: new time`,
    before: { departsAt: l.departsAt.toISOString(), arrivesAt: l.arrivesAt.toISOString() },
    after: { departsAt: t.departsAt.toISOString(), arrivesAt: t.arrivesAt.toISOString() },
  });
  return done("legTimeSaved");
}

const freshKind = async (tx: Tx, tripId: string) => {
  const left = await tx.tripLeg.count({ where: { tripId } });
  await tx.trip.update({ where: { id: tripId }, data: { kind: left ? "long" : "road", version: { increment: 1 } } });
};

/** Called off: it stays to be seen, but no way, night or clash counts it any more. */
export async function cancelLegIn(tx: Tx, d: Doer, id: string, version: string, now: Date): Promise<ActionResult> {
  const l = await lockedLeg(tx, id);
  if (!l) return refuse("gone");
  if (l.cancelledAt) return done("legCancelled");
  if (String(l.version) !== version) return refuse("stale");
  if (l.landedAt) return refuse("legGone");
  await tx.tripLeg.update({ where: { id }, data: { cancelledAt: now, cancelledForId: l.trip?.programmeId ?? null, tripId: null, version: { increment: 1 } } });
  if (l.trip) await freshKind(tx, l.trip.id);
  await audit(tx, d.actor, d.via, { action: "ticket.cancel", ...legEntity(l), summary: `${legName(l)}: called off`, before: { cancelled: false }, after: { cancelled: true } });
  return done("legCancelled");
}

export async function uncancelLegIn(tx: Tx, d: Doer, id: string, version: string): Promise<ActionResult> {
  const l = await lockedLeg(tx, id);
  if (!l) return refuse("gone");
  if (!l.cancelledAt) return done("undone");
  if (String(l.version) !== version) return refuse("stale");
  const its = l.cancelledForId ? await tx.programme.findUnique({ where: { id: l.cancelledForId }, select: { id: true, kind: true, trip: { select: { legs: { select: { position: true } } } } } }) : null;
  // A private one stays private: back on its own programme, whatever became of that, or not at all.
  if (its?.kind === "private" && freePosition(its.trip?.legs.map((x) => x.position) ?? []) === null) return refuse("tooManyLegs");
  const p = its?.kind === "private" ? its : its && (await tx.programme.findFirst({ where: { id: its.id, ...LIVE }, select: { id: true } }));
  await tx.tripLeg.update({ where: { id }, data: { cancelledAt: null, cancelledForId: null, version: { increment: 1 } } });
  await hang(tx, [l], p?.id ?? null);
  // The last free place was taken this very moment: a private one never stands alone, so nothing is changed.
  if (its?.kind === "private" && !(await tx.tripLeg.findUniqueOrThrow({ where: { id }, select: { tripId: true } })).tripId) throw new Error("No place left on the private programme");
  await audit(tx, d.actor, d.via, { action: "ticket.restore", ...legEntity(l), summary: `${legName(l)}: on again`, before: { cancelled: true }, after: { cancelled: false } });
  return done("undone");
}

/** Somebody else drives or arranges it now, or it goes elsewhere: the link of the one before must not work on. */
export const endLinks = (tx: Tx, legId: string, purposes: RidePurpose[]) => tx.rideLink.updateMany({ where: { legId, purpose: { in: purposes }, endedAt: null, usedAt: null }, data: { endedAt: new Date() } });

/** Hangs these on a programme (or on the one that suits their time); what suits none stands on its own. */
async function hang(tx: Tx, legs: readonly { id: string; departsAt: Date; arrivesAt: Date }[], to: string | null) {
  if (!legs.length) return;
  const reach = 4 * 86_400_000;
  const near = to
    ? []
    : await tx.programme.findMany({
        where: { ...LIVE, kind: { not: "private" }, startsAt: { gte: new Date(Math.min(...legs.map((l) => l.departsAt.getTime())) - reach - 86_400_000), lt: new Date(Math.max(...legs.map((l) => l.arrivesAt.getTime())) + reach) } },
        select: { id: true, startsAt: true, endsAt: true },
      });
  for (const l of legs) {
    const programmeId = to ?? programmeFor(l, near);
    if (!programmeId) continue;
    const trip = (await tx.trip.findUnique({ where: { programmeId }, select: { id: true, legs: { select: { position: true } } } })) ?? { ...(await tx.trip.create({ data: { programmeId, kind: "long" }, select: { id: true } })), legs: [] };
    const position = freePosition(trip.legs.map((x) => x.position));
    if (position === null) continue;
    await tx.tripLeg.update({ where: { id: l.id }, data: { tripId: trip.id, position } });
    await tx.trip.update({ where: { id: trip.id }, data: { kind: "long", version: { increment: 1 } } });
  }
}

/**
 * Before a programme is deleted, or once it is postponed or cancelled: its flights and trains still ahead go
 * to the next (or last) programme that suits them, else they stand on their own. Those of a private
 * programme go with it, and so do car legs and old ones when it is deleted. Gives back files to remove.
 */
export async function loosenLegs(tx: Tx, programmeId: string, how: { gone: boolean; now: Date }): Promise<string[]> {
  const p = await tx.programme.findUnique({ where: { id: programmeId }, select: { kind: true, trip: { select: { id: true } } } });
  if (!p) return [];
  const mine = await tx.tripLeg.findMany({ where: { OR: [...(p.trip ? [{ tripId: p.trip.id }] : []), { cancelledForId: programmeId }] }, select: { id: true, mode: true, departsAt: true, arrivesAt: true, cancelledAt: true, ...LEG_FILES } });
  const keep = mine.filter((l) => p.kind !== "private" && !l.cancelledAt && byRailOrAir(l.mode) && l.arrivesAt > how.now);
  const drop = how.gone ? mine.filter((l) => !keep.includes(l)) : [];
  if (drop.length) await tx.tripLeg.deleteMany({ where: { id: { in: drop.map((l) => l.id) } } });
  if (keep.length && p.trip) {
    await tx.tripLeg.updateMany({ where: { id: { in: keep.map((l) => l.id) } }, data: { tripId: null, version: { increment: 1 } } });
    await freshKind(tx, p.trip.id);
    await hang(tx, keep, null);
  }
  return drop.flatMap(filesOfLeg);
}

/** The files that hang on a flight or train: the ticket, the photo of the vehicle there, one sent in and not answered. */
export const LEG_FILES = { fileKey: true, ridePhotoKey: true, links: { where: { photoKey: { not: null } }, select: { photoKey: true } } } as const;
export const filesOfLeg = (l: { fileKey: string | null; ridePhotoKey: string | null; links: { photoKey: string | null }[] }): string[] => [l.fileKey, l.ridePhotoKey, ...l.links.map((x) => x.photoKey)].filter((k) => k !== null);

/** The tickets' photos and PDFs go 30 days after the journey (owner, 26 Dec 2026). The worker does it; how many went. */
export async function dropOldTickets(now: Date): Promise<number> {
  // A driver sent in through a link that the office never answered: that number goes as well.
  const before = new Date(now.getTime() - 30 * 86_400_000);
  await prisma.rideLink.updateMany({ where: { answerSealed: { not: null }, leg: { arrivesAt: { lt: before } } }, data: { answerSealed: null, decidedAt: now } });
  // And the photos of the vehicles there.
  for (const x of await prisma.rideLink.findMany({ where: { photoKey: { not: null }, leg: { arrivesAt: { lt: before } } }, select: { id: true, photoKey: true }, take: 100 })) {
    const { count } = await prisma.rideLink.updateMany({ where: { id: x.id, photoKey: x.photoKey }, data: { photoKey: null, photoType: null } });
    if (count) await removeStoredFile(x.photoKey!);
  }
  for (const l of await prisma.tripLeg.findMany({ where: { ridePhotoKey: { not: null }, arrivesAt: { lt: before } }, select: { id: true, ridePhotoKey: true }, take: 100 })) {
    const { count } = await prisma.tripLeg.updateMany({ where: { id: l.id, ridePhotoKey: l.ridePhotoKey }, data: { ridePhotoKey: null, ridePhotoType: null } });
    if (count) await removeStoredFile(l.ridePhotoKey!);
  }
  const old = await prisma.tripLeg.findMany({ where: { fileKey: { not: null }, arrivesAt: { lt: before } }, select: { id: true, fileKey: true }, take: 100 });
  for (const l of old) {
    // The row first: a file nobody points to is harmless, a ticket that opens nothing is not.
    const { count } = await prisma.tripLeg.updateMany({ where: { id: l.id, fileKey: l.fileKey }, data: { fileKey: null, fileName: null, fileType: null, fileSize: null } });
    if (count) await removeStoredFile(l.fileKey!);
  }
  return old.length;
}

// ---- A stay in Delhi: the sitting days one after another ----

/** Days between two sittings that are still one stay (a weekend, or a holiday beside it). */
const STAY_GAP = 4;

/** The sittings around this one that belong to the same stay, the first and the last. */
export async function visitOf(programmeId: string): Promise<{ first: VisitDay; last: VisitDay; days: number; ids: string[] } | null> {
  const p = await prisma.programme.findUnique({ where: { id: programmeId }, select: { id: true, kind: true, startsAt: true, endsAt: true } });
  if (!p || p.kind !== "parliament") return null;
  const around = await prisma.programme.findMany({ where: { ...LIVE, kind: "parliament", startsAt: { gte: new Date(p.startsAt.getTime() - 70 * 86_400_000), lt: new Date(p.startsAt.getTime() + 70 * 86_400_000) } }, orderBy: { startsAt: "asc" }, select: { id: true, startsAt: true, endsAt: true } });
  return visitsFrom(around).find((v) => v.ids.includes(p.id)) ?? null;
}
interface VisitDay {
  id: string;
  startsAt: Date;
  endsAt: Date;
}
export function visitsFrom(rows: readonly VisitDay[]): { first: VisitDay; last: VisitDay; days: number; ids: string[] }[] {
  const out: { first: VisitDay; last: VisitDay; days: number; ids: string[] }[] = [];
  for (const r of rows) {
    const v = out.at(-1);
    if (v && istDateKey(r.startsAt) <= addDaysKey(istDateKey(v.last.startsAt), STAY_GAP)) {
      v.last = r;
      v.ids.push(r.id);
      v.days = v.ids.length;
    } else out.push({ first: r, last: r, days: 1, ids: [r.id] });
  }
  return out;
}
