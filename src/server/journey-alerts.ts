import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Due } from "@/lib/alert-due";
import { dueForLeg, dueForVisit, leftForStation, type DueLeg, type DueVisit, type EndBase } from "@/lib/journey-due";
import { beAtStation, goesOnWith, legFrom, legTo, rideState } from "@/lib/journey-rules";
import { stateOfStop } from "@/lib/where-now";
import { stateAt } from "@/lib/where-region";
import type { StateCode } from "@/lib/state-names";
import { addDaysKey, istDateKey, istDayRange } from "@/lib/time";
import { haversineKm, type Point } from "@/lib/travel-estimate";
import { dueAt } from "@/lib/programme-rules";
import { daysBetween } from "@/lib/work-rules";
import { prisma } from "@/lib/db";
import { legsOfDay, visitsFrom } from "@/server/journeys";
import { carsAtHome } from "@/server/day-cars";
import { stationTimes } from "@/server/station-times";

// What the tickets have to say now (update 7): read here, decided in src/lib/journey-due.ts. Those of a
// private programme are never read: a message would tell where it is.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const LIVE = { status: { in: ["planned", "attended"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };
/** A home or office is "there" within so many km of the station. */
const NEAR_KM = 150;
/** So many days between a ticket and its programme, and the ticket is asked about. */
const APART = 2;

const stateOf = (at: Point | null, text: string): StateCode | null => (at ? stateAt(at.latitude, at.longitude) : null) ?? stateOfStop(text);

export async function dueJourneys(now: Date, lead: number): Promise<Due[]> {
  const since = new Date(now.getTime() - 16 * HOUR);
  const [rows, sittings, notes, nights, bases, times] = await Promise.all([
    prisma.tripLeg.findMany({
      where: {
        AND: [
          { mode: { in: ["flight", "train"] }, arrivesAt: { gt: since }, departsAt: { lt: new Date(now.getTime() + 120 * DAY) } },
          { OR: [{ cancelledAt: null }, { cancelledAt: { gt: new Date(now.getTime() - DAY) } }] },
          { OR: [{ tripId: null, OR: [{ cancelledForId: null }, { cancelledFor: { kind: { not: "private" } } }] }, { trip: { programme: { kind: { not: "private" } } } }] },
        ],
      },
      include: {
        fromPlace: { select: { latitude: true, longitude: true } },
        toPlace: { select: { latitude: true, longitude: true } },
        pickupPerson: { select: { name: true } },
        links: { where: { usedAt: { not: null }, decidedAt: null, answerSealed: { not: null } }, orderBy: { createdAt: "desc" }, take: 1, select: { id: true, usedAt: true } },
        trip: { select: { departedAt: true, arrivedAt: true, programme: { select: { id: true, kind: true, status: true, startsAt: true, reachAt: true, endsAt: true, overAt: true } } } },
      },
      orderBy: { departsAt: "asc" },
      take: 200,
    }),
    prisma.programme.findMany({ where: { ...LIVE, kind: "parliament", startsAt: { gt: new Date(now.getTime() - 40 * DAY), lt: new Date(now.getTime() + 60 * DAY) } }, orderBy: { startsAt: "asc" }, select: { id: true, startsAt: true, endsAt: true, createdAt: true } }),
    prisma.visitNote.findMany({ where: { at: { gt: new Date(now.getTime() - 200 * DAY) } }, select: { key: true } }).then((n) => new Set(n.map((x) => x.key))),
    prisma.nightStay.findMany({ where: { night: { gte: new Date(now.getTime() - 2 * DAY) } }, select: { night: true } }).then((n) => new Set(n.map((x) => x.night.toISOString().slice(0, 10)))),
    prisma.memberBase.findMany({ where: { endedAt: null, inCharge: { active: true, deletedAt: null } }, select: { id: true, label: true, place: { select: { latitude: true, longitude: true } } } }),
    stationTimes(),
  ]);
  if (!rows.length && !sittings.length) return [];

  // The road to the station is worked out only for what leaves soon.
  const soon = rows.filter((l) => !l.cancelledAt && l.departsAt > now && l.departsAt.getTime() < now.getTime() + 2 * DAY);
  const before = new Map((await Promise.all([...new Set(soon.map((l) => istDateKey(l.departsAt)))].map((d) => legsOfDay(d, now)))).flat().map((l) => [l.id, l.before]));
  const visits = visitsFrom(sittings);
  // What the offices at both ends were told, for "once more the evening before".
  const told = new Map(soon.length ? (await prisma.alert.findMany({ where: { kind: "journey", OR: soon.flatMap((l) => [{ key: { startsWith: `journey:coming:${l.id}:` } }, { key: { startsWith: `journey:leaving:${l.id}:` } }]) }, select: { key: true, createdAt: true } })).map((a) => [a.key, a.createdAt]) : []);
  const on = rows.filter((l) => !l.cancelledAt);
  // What is on the schedule between two of them: then the second is no change on the way.
  const between = on.length > 1 ? await prisma.programme.findMany({ where: { ...LIVE, startsAt: { lt: on[on.length - 1].departsAt }, endsAt: { gt: on[0].departsAt } }, select: { startsAt: true, endsAt: true } }) : [];
  const homeCars = await carsAtHome(on.filter((l) => l.arrivesAt > now && l.rideState !== "no" && !l.pickupPerson && !l.pickupName).map((l) => l.id), now);
  const out: Due[] = [];

  const baseNear = (p: Point | null): EndBase | null => {
    if (!p) return null;
    const near = bases
      .flatMap((b) => (b.place.latitude === null || b.place.longitude === null ? [] : [{ b, km: haversineKm(p, { latitude: b.place.latitude, longitude: b.place.longitude }) }]))
      .filter((x) => x.km <= NEAR_KM)
      .sort((a, b) => a.km - b.km)[0];
    return near ? { id: near.b.id, name: near.b.label } : null;
  };

  for (const l of rows) {
    const p = l.trip && LIVE.status.in.includes(l.trip.programme.status) ? l.trip.programme : null;
    const due = p ? dueAt(p) : null;
    const outward = !!due && l.departsAt < due;
    const goesOn = on.some((o) => o.id !== l.id && goesOnWith(l, o, between));
    const change = on.some((o) => o.id !== l.id && goesOnWith(o, l, between));
    const first = !!p && on.find((o) => o.trip?.programme.id === p.id)?.id === l.id;
    const moved = l.landedAt || l.departsAt <= now ? null : fitOf(l, p, visits);
    const leg: DueLeg = {
      id: l.id,
      mode: l.mode as "flight" | "train",
      carrier: l.carrier,
      from: l.fromText,
      to: l.toText,
      departsAt: l.departsAt,
      arrivesAt: l.arrivesAt,
      newTime: !!(l.plannedDepartsAt ?? l.plannedArrivesAt),
      driver: l.pickupPerson?.name ?? l.pickupName,
      wait: l.rideWait,
      boarded: !!l.boardedAt,
      landed: !!l.landedAt,
      cancelledAt: l.cancelledAt,
      createdAt: l.createdAt,
      updatedAt: l.updatedAt,
      // The car from home fetches them: nothing is missing.
      ride: homeCars.has(l.id) ? "no" : rideState({ state: l.rideState, driver: l.pickupPerson?.name ?? l.pickupName, by: l.rideBy }),
      sentIn: l.links[0] ? { id: l.links[0].id, at: l.links[0].usedAt! } : null,
      rideByOffice: l.rideBy === "office",
      goesOn,
      change,
      // "Left yet?" of its programme asks about the first one there.
      asked: outward && first && p?.status === "planned",
      gone: outward ? !!(l.trip?.departedAt ?? l.trip?.arrivedAt) : leftForStation(p?.overAt ?? null, before.get(l.id)?.leaveBy ?? beAtStation(l, times), lead),
      arrived: outward && !!l.trip?.arrivedAt,
      leaveBy: before.get(l.id)?.leaveBy ?? null,
      beBy: beAtStation(l, times),
      moved: moved !== null && notes.has(`moved:${l.id}:${moved}`) ? null : moved,
      comesTo: goesOn ? null : baseNear(legTo(l)),
      leavesFrom: change ? null : baseNear(legFrom(l)),
      told,
    };
    out.push(...dueForLeg(leg, now, lead));
  }

  const legs = on.map((l) => ({ departsAt: l.departsAt, arrivesAt: l.arrivesAt, programmeId: l.trip?.programme.id ?? null, from: stateOf(legFrom(l), l.fromText), to: stateOf(legTo(l), l.toText) }));
  const created = new Map(sittings.map((s) => [s.id, s.createdAt]));
  const today = istDateKey(now);
  for (const v of visits) {
    const firstDay = istDateKey(v.first.startsAt);
    const lastDay = istDateKey(v.last.startsAt);
    if (lastDay < today || firstDay > addDaysKey(today, 20)) continue;
    const mine = (id: string | null) => !!id && v.ids.includes(id);
    const days = sittings.filter((s) => v.ids.includes(s.id));
    const weekends: DueVisit["weekends"] = [];
    for (const [i, a] of days.slice(0, -1).entries()) {
      const b = days[i + 1];
      const between = Array.from({ length: Math.max(0, daysBetween(istDateKey(a.startsAt), istDateKey(b.startsAt)) - 1) }, (_, n) => addDaysKey(istDateKey(a.startsAt), n + 1));
      const saturday = between.length >= 2 ? between.find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 6) : undefined;
      if (saturday && !between.some((d) => nights.has(d)) && !legs.some((l) => l.departsAt >= a.startsAt && l.departsAt < b.startsAt)) weekends.push({ saturday, beforeId: a.id });
    }
    out.push(
      ...dueForVisit(
        {
          firstId: v.first.id,
          lastId: v.last.id,
          firstDay,
          lastDay,
          addedAt: new Date(Math.max(...v.ids.map((id) => created.get(id)!.getTime()))),
          hasOut: legs.some((l) => l.arrivesAt <= v.first.endsAt && l.arrivesAt.getTime() > v.first.startsAt.getTime() - 5 * DAY && (l.to === "DL" || (l.to === null && mine(l.programmeId)))),
          hasBack: legs.some((l) => l.departsAt >= istDayRange(lastDay).start && l.departsAt.getTime() < v.last.endsAt.getTime() + 5 * DAY && (l.from === "DL" || (l.from === null && mine(l.programmeId)))),
          weekends,
        },
        notes,
        now,
      ),
    );
  }
  return out;
}

/** Null: it fits its programme. "": it belongs to none. Else the day of the programme it is too far from. */
function fitOf(l: { departsAt: Date; arrivesAt: Date }, p: { id: string; startsAt: Date; endsAt: Date } | null, visits: ReturnType<typeof visitsFrom>): string | null {
  if (!p) return "";
  const visit = visits.find((v) => v.ids.includes(p.id));
  // Weekends home between two sittings belong to the stay.
  const [from, until] = visit ? [visit.first.startsAt, visit.last.endsAt] : [p.startsAt, p.endsAt];
  const early = daysBetween(istDateKey(l.arrivesAt), istDateKey(from));
  const late = daysBetween(istDateKey(until), istDateKey(l.departsAt));
  return early >= APART ? istDateKey(from) : late >= APART ? istDateKey(until) : null;
}

/** Whom a message about one flight or train concerns besides the logins: who goes with it, and who drives there. */
export async function peopleOfLeg(db: Prisma.TransactionClient, legId: string): Promise<{ tripId: string | null; day: string } | null> {
  const l = await db.tripLeg.findUnique({ where: { id: legId }, select: { tripId: true, departsAt: true } });
  return l && { tripId: l.tripId, day: istDateKey(l.departsAt) };
}
