import "server-only";
import { prisma } from "@/lib/db";
import type { GapStatus } from "@/lib/conflicts";
import { istDateKey, istDayRange } from "@/lib/time";
import { firstWay, ownHere, pointOf } from "@/server/day-ways";
import { askRoadsLater, keptRoads } from "@/server/road-routes";
import { LEG_ENDS, legPairs, stationTimes, withRoads, type TimedLeg } from "@/server/station-times";
import { tripTroubles, type TripTrouble } from "@/lib/trip-troubles";
import { legJourneys, markFrom, MARK_UNTIL_HOURS, nextStep, overlaps, type PersonRole, type TripStep } from "@/lib/trip-rules";
import { breakOf, breakShort, leaveWithBreak, type Break } from "@/lib/trip-break";
import { CAR, carView, type TripCarView } from "@/lib/car-words";
import { openTo, type Eyes } from "@/lib/private";
import { dueAt, fromAt } from "@/lib/programme-rules";
import type { BaseKind, StartKind } from "@/lib/stay-rules";
import { visitOf } from "@/server/journeys";
import { membersAmong, notTheMember } from "@/server/member-people";
import { getBases, startOf } from "@/server/stays";
import { baseRegion, dayStates } from "@/server/where";
import { inDelhi } from "@/lib/day-states";
import { BUFFER_MIN, dayAnalysis } from "@/server/programme-plan";

// What the programme page shows under "യാത്ര" (app-18), and the choices of the sheet (app-19).
// The travel time comes from the same day plan as the clash check, so both always agree.

/** Where somebody works, for the order of the pickers on a day in Delhi. */
const BASE = { select: { label: true, place: { select: { name: true, address: true, latitude: true, longitude: true } } } } as const;

export interface Choice {
  id: string;
  name: string;
  role: PersonRole;
}

export interface LegLine {
  id: string;
  mode: string;
  fromText: string;
  toText: string;
  departsAt: Date;
  arrivesAt: Date;
  carrier: string | null;
}

export interface TripView {
  tripId: string | null;
  /** 0 when there is no trip row yet. */
  version: number;
  /** The first programme of its day: the trip starts at a place, not at another programme. */
  first: boolean;
  /** Where it starts: the programme before it, or the starting place. */
  fromTitle: string | null;
  /** The programme before it is private: neither its name nor how far it is (DECISIONS 31). */
  fromPrivate: boolean;
  fromPlace: string | null;
  /** Where the night before was spent (the first of its day), when that place is known. */
  start: { kind: StartKind; name: string | null; baseId: string | null } | null;
  /** The answer to "where does the day start": the night's place ("stay"), the id of a home or office, or another place ("other"). */
  startChoice: string;
  /** The homes and offices that can be chosen; `label` "" = just that word. */
  bases: { id: string; kind: BaseKind; label: string }[];
  /** The one chosen. */
  startBase: { kind: BaseKind; label: string } | null;
  /** Programmes later that day which have not left: they follow a change here. */
  laterToday: number;
  minutes: number | null;
  km: number | null;
  /** The office typed the km or minutes. */
  own: boolean;
  ownKm: number | null;
  ownMinutes: number | null;
  leaveBy: Date | null;
  /** The same also after a private one, where it is not said: only for the time a question is sent. */
  askLeave: Date | null;
  /** Too far by car and no flight or train yet: no time to leave is said. */
  far: boolean;
  /** From the programme before it: "tight" or "conflict" are said quietly under the travel. */
  gap: GapStatus | null;
  /** Expected to start this many minutes late because of earlier delays (0 = on time). */
  lateMinutes: number;
  driver: Choice | null;
  vehicle: { id: string; name: string; number: string | null } | null;
  /** The car in names, also one that is not ours. */
  car: TripCarView;
  /** A break on the way there, and so many minutes too few for it. */
  pause: Break | null;
  short: number;
  people: Choice[];
  departedAt: Date | null;
  arrivedAt: Date | null;
  /** The two times somebody said are right though they look wrong. */
  reasonFor: string | null;
  /** When they left from there. */
  overAt: Date | null;
  /** It has begun: leaving from there can be given. */
  begun: boolean;
  step: TripStep | null;
  /** Left / Arrived may be marked now (from 12 h before the start to 12 h after the end). */
  markable: boolean;
  /** The other trips the chosen driver is on at the same time. One of a private programme is told only to those who see it. */
  driverBusy: { id: string; kind: string; title: string }[];
  /** Somebody switched off, a licence or a vehicle's paper that is over by that day; none once it is over. */
  troubles: TripTrouble[];
  /** Flight / train / car legs, in time order (no ticket or phone here). */
  legs: LegLine[];
  /** With legs there: when to leave for the first of them, and when they are at the place after the last. */
  legsLeave: Date | null;
  legsReach: Date | null;
  /** They are at the place after start − buffer: that time, else null. */
  legsLate: Date | null;
  /** Who can go along. */
  choices: Choice[];
}

const LIVE = { notIn: ["cancelled", "postponed"] };
const SCHEDULED = [{ invitation: null }, { invitation: "accepted" }];

export async function tripView(programmeId: string, now: Date): Promise<TripView | null> {
  const p = await prisma.programme.findUnique({
    where: { id: programmeId },
    select: {
      id: true,
      kind: true,
      startsAt: true,
      reachAt: true,
      endsAt: true,
      overAt: true,
      status: true,
      invitation: true,
      place: { select: { id: true, latitude: true, longitude: true } },
      trip: {
        include: {
          driver: { select: { id: true, name: true, role: true, active: true, licenceUntil: true } },
          vehicle: { select: { id: true, name: true, number: true, active: true, papers: { select: { kind: true, label: true, validUntil: true }, orderBy: { createdAt: "asc" } } } },
          carChoice: CAR.carChoice,
          rideLeg: CAR.rideLeg,
          fromPlace: { select: { id: true, name: true, latitude: true, longitude: true } },
          people: { include: { person: { select: { id: true, name: true, role: true, active: true } } }, orderBy: { createdAt: "asc" } },
          legs: { select: { id: true, ...LEG_ENDS, carrier: true }, orderBy: [{ departsAt: "asc" }, { position: "asc" }] },
        },
      },
    },
  });
  if (!p || p.status === "cancelled" || p.status === "postponed") return null;
  if (p.invitation === "open" || p.invitation === "declined") return null;
  const self = await membersAmong(prisma, (p.trip?.people ?? []).map((x) => x.personId));
  const t = p.trip;
  const due = dueAt(p);
  const dateKey = istDateKey(p.startsAt);
  const day = await dayAnalysis(prisma, dateKey);
  const gap = day.gaps.find((g) => g.toId === p.id) ?? null;

  let minutes: number | null = null;
  let km: number | null = null;
  let leaveBy: Date | null = null;
  let far = false;
  let fromTitle: string | null = null;
  let fromPrivate = false;
  const [start, bases] = gap ? [null, null] : await Promise.all([startOf(dateKey), getBases()]);
  const before = gap ? await prisma.programme.findUnique({ where: { id: gap.fromId }, select: { kind: true, placeId: true } }) : null;
  // Typed for another road (a programme was put before it since): they do not count.
  const typed = ownHere(t, gap?.fromId ?? null, gap ? before?.placeId : (t?.fromPlace?.id ?? start?.place.id), p.place?.id ?? null);
  const own = typed !== null;
  const fromId = t?.fromPlace?.id;
  // Homes and offices are said by that word or by the name given to them, never by their address.
  const startBase = fromId ? (bases?.all.find((b) => b.place.id === fromId) ?? null) : null;
  const startChoice = !fromId ? "stay" : (startBase?.id ?? "other");
  const laterToday = p.kind === "private" ? 0 : await prisma.programme.count({ where: { startsAt: { gt: p.startsAt, lt: istDayRange(dateKey).end }, endsAt: { gt: new Date() }, kind: { not: "private" }, status: LIVE, AND: [{ OR: SCHEDULED }, { OR: [{ trip: null }, { trip: { departedAt: null } }] }] } });
  if (gap) {
    minutes = gap.travelMinutes;
    km = gap.estimate?.roadKm ?? null;
    leaveBy = gap.leaveBy;
    far = gap.far;
    fromPrivate = before?.kind === "private";
    if (fromPrivate) far = false;
    fromTitle = fromPrivate ? null : (day.programmes.find((x) => x.id === gap.fromId)?.title ?? null);
    // The office's own figures for this trip may stand; an estimate would say where the private one is.
    if (fromPrivate && !own) minutes = km = null;
  } else {
    ({ minutes, km, leaveBy, far } = await firstWay(t?.fromPlace ?? start?.place, p.place, due, typed));
  }

  const legTimes = await legsThere((t?.legs ?? []).filter((l) => l.departsAt < due), gap ? (fromPrivate ? null : { programmeId: gap.fromId }) : { place: t?.fromPlace ?? start?.place }, p.place, due);

  const pause = breakOf(t, legTimes.legsReach !== null || !!gap?.journeyId);
  const ended = gap ? (day.programmes.find((x) => x.id === gap.fromId)?.officialEnd ?? null) : null;
  // Is the driver on another trip at the same time (from leaving until that programme ends)?
  const driverBusy: TripView["driverBusy"] = [];
  if (t?.driverId) {
    const { start, end } = istDayRange(dateKey);
    const others = await prisma.trip.findMany({
      where: { driverId: t.driverId, programmeId: { not: p.id }, programme: { startsAt: { lt: end }, endsAt: { gt: start }, status: LIVE, OR: SCHEDULED } },
      select: { programme: { select: { id: true, title: true, kind: true, startsAt: true, reachAt: true, endsAt: true } } },
    });
    const span = (id: string, s: Date, e: Date, leave: Date | null) => ({ from: leave && leave < s ? leave : s, to: e, id });
    const mine = span(p.id, due, p.endsAt, leaveBy);
    for (const o of others) {
      const g = day.gaps.find((x) => x.toId === o.programme.id);
      if (overlaps(mine, span(o.programme.id, dueAt(o.programme), o.programme.endsAt, g?.leaveBy ?? null))) driverBusy.push({ id: o.programme.id, kind: o.programme.kind, title: o.programme.title });
    }
  }

  return {
    tripId: t?.id ?? null,
    version: t?.version ?? 0,
    first: !gap,
    fromTitle,
    fromPrivate,
    fromPlace: gap || startChoice !== "other" ? null : (t?.fromPlace?.name ?? null),
    startChoice,
    startBase: startBase && { kind: startBase.kind, label: startBase.label },
    bases: (bases?.all ?? []).filter((b) => !b.ended || b.id === startBase?.id).map(({ id, kind, label }) => ({ id, kind, label })),
    laterToday,
    start: start ? { kind: start.kind, name: start.name, baseId: start.base?.id ?? null } : null,
    minutes,
    km,
    own,
    ownKm: typed?.ownKm ?? null,
    ownMinutes: typed?.ownMinutes ?? null,
    leaveBy: fromPrivate && !own ? null : leaveWithBreak(leaveBy, pause, ended),
    askLeave: leaveWithBreak(leaveBy, pause, ended),
    pause,
    short: gap && !fromPrivate ? breakShort(pause, gap.availableMinutes, gap.travelMinutes) : 0,
    car: carView(t, p.id),
    far: far && !(t?.legs ?? []).some((l) => l.departsAt < due),
    gap: gap?.status ?? null,
    // Late because of a private one, or through one: how late is not said.
    lateMinutes: day.programmes.some((x) => x.kind === "private" && x.id !== p.id && x.start <= p.startsAt) ? 0 : (day.forecast[p.id]?.lateMinutes ?? 0),
    driver: t?.driver ? { id: t.driver.id, name: t.driver.name, role: t.driver.role as PersonRole } : null,
    vehicle: t?.vehicle ? { id: t.vehicle.id, name: t.vehicle.name, number: t.vehicle.number } : null,
    people: (t?.people ?? []).filter((x) => !self.has(x.personId)).map((x) => ({ id: x.person.id, name: x.person.name, role: x.person.role as PersonRole })),
    departedAt: t?.departedAt ?? null,
    arrivedAt: t?.arrivedAt ?? null,
    reasonFor: t?.timesReasonFor ?? null,
    overAt: p.overAt,
    begun: now >= fromAt(p) || !!t?.arrivedAt,
    step: nextStep(t ?? null),
    markable: now >= markFrom(fromAt(p), t?.legs) && now.getTime() <= p.endsAt.getTime() + MARK_UNTIL_HOURS * 3_600_000,
    driverBusy,
    troubles: t && now < p.endsAt && !t.arrivedAt ? tripTroubles(dateKey, { driver: t.driver, vehicle: t.vehicle, people: t.people.map((x) => x.person) }) : [],
    legs: (t?.legs ?? []).map(({ id, mode, fromText, toText, departsAt, arrivesAt, carrier }) => ({ id, mode, fromText, toText, departsAt, arrivesAt, carrier })),
    ...legTimes,
    choices: await alongChoices(dateKey, (t?.people ?? []).map((x) => x.personId)),
  };
}

/** Who can go along on that day: everybody in use, and those on the trip already. */
async function alongChoices(day: string, on: string[]): Promise<Choice[]> {
  const [everyone, states] = await Promise.all([
    prisma.person.findMany({
      // The member is not somebody who goes along.
      where: { ...(await notTheMember(prisma)), deletedAt: null, OR: [{ active: true }, { id: { in: on } }] },
      select: { id: true, name: true, role: true, base: BASE },
      orderBy: [{ role: "asc" }, { name: "asc" }],
    }),
    dayStates(day, day),
  ]);
  // On a day in Delhi the staff of the office there come first.
  const away = inDelhi(states.get(day));
  const there = (x: (typeof everyone)[number]) => (away && x.base && baseRegion(x.base)?.state === "DL" ? 0 : 1);
  return everyone.sort((a, b) => there(a) - there(b)).map((d) => ({ id: d.id, name: d.name, role: d.role as PersonRole }));
}

export interface AlongSheet {
  programmeId: string;
  people: string[];
  choices: Choice[];
  /** Later programmes of the day that follow. */
  later: number;
  /** From the row of the day: for the whole rest of it, never for one alone. */
  wholeDay?: boolean;
}
/** The people sheet of the day's row: from this programme on. */
export async function alongSheet(programmeId: string, day: string): Promise<AlongSheet> {
  const on = (await prisma.tripPerson.findMany({ where: { trip: { programmeId } }, select: { personId: true } })).map((x) => x.personId);
  return { programmeId, people: on, choices: await alongChoices(day, on), later: 0, wholeDay: true };
}

/** When to leave for the first flight or train there, and when they are at the place after the last. */
async function legsThere(legs: TimedLeg[], from: { programmeId: string } | { place: Parameters<typeof pointOf>[0] } | null, to: Parameters<typeof pointOf>[0], due: Date): Promise<Pick<TripView, "legsLeave" | "legsReach" | "legsLate">> {
  if (!legs.length) return { legsLeave: null, legsReach: null, legsLate: null };
  const a = !from ? null : pointOf("place" in from ? from.place : (await prisma.programme.findUnique({ where: { id: from.programmeId }, select: { place: { select: { latitude: true, longitude: true } } } }))?.place);
  const b = pointOf(to);
  const [{ roads, missing }, times] = await Promise.all([keptRoads(prisma, legPairs(legs, a, b)), stationTimes()]);
  askRoadsLater(missing);
  const [j] = legJourneys({ id: "", startsAt: due, endsAt: due }, null, withRoads(legs, a, b, times, roads));
  return { legsLeave: j.departAt, legsReach: j.arriveAt, legsLate: j.arriveAt.getTime() > due.getTime() - BUFFER_MIN * 60_000 ? j.arriveAt : null };
}

/** The page of a programme's flights and trains: the programme, and for a day in Parliament the whole stay. */
export async function tripPage(programmeId: string) {
  const [p, visit] = await Promise.all([prisma.programme.findUnique({ where: { id: programmeId }, select: { id: true, kind: true, title: true, startsAt: true, endsAt: true, status: true, invitation: true } }), visitOf(programmeId)]);
  if (!p) return null;
  const { status, invitation, ...rest } = p;
  return { ...rest, live: (invitation === null || invitation === "accepted") && status !== "cancelled" && status !== "postponed", visit };
}

/** The next trips somebody is on: drives, goes along or picks up. A private one is left out for whoever does not see it. */
export async function comingTrips(personId: string, now: Date, eyes: Eyes, take = 20) {
  const mine = { OR: [{ driverId: personId }, { people: { some: { personId } } }, { legs: { some: { pickupPersonId: personId } } }] };
  const rows = await prisma.trip.findMany({
    where: { ...mine, arrivedAt: null, programme: { AND: [openTo(eyes)], endsAt: { gt: now }, status: LIVE, OR: SCHEDULED } },
    select: { driverId: true, people: { where: { personId }, select: { personId: true } }, legs: { where: { pickupPersonId: personId }, select: { id: true } }, programme: { select: { id: true, title: true, kind: true, startsAt: true } } },
    orderBy: { programme: { startsAt: "asc" } },
    take,
  });
  return rows.map((r) => ({
    id: r.programme.id,
    title: r.programme.title,
    date: istDateKey(r.programme.startsAt),
    as: [...(r.driverId === personId ? ["driver" as const] : []), ...(r.people.length ? ["along" as const] : []), ...(r.legs.length ? ["pickup" as const] : [])],
  }));
}
