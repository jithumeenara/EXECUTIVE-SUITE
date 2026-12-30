import "server-only";
import { placeWords, DEFAULT_RADIUS_KM, hasPosition, isTravelDay, SAME_PLACE_KM, MESSAGE_LIMIT, onTheWayKey, wayFacts, worksOnTheWay, type Found } from "@/lib/on-the-way";
import { at, type Due } from "@/lib/alert-due";
import { EVENING, MORNING } from "@/lib/alerts";
import { dueAt } from "@/lib/programme-rules";
import { startOf } from "@/server/stays";
import { dayRoom, notOffered, ticketsOf } from "@/server/visits";
import { prisma } from "@/lib/db";
import { MOVE_OFFICERS, officerNames } from "@/lib/officers";
import { addDaysKey, istDateKey, istDayRange } from "@/lib/time";
import { estimateTravel, haversineKm, type Point } from "@/lib/travel-estimate";
import { FAR_ROAD_MIN } from "@/lib/conflicts";
import { getSetting } from "@/server/system-settings";

// Works near a programme and on the way of a day (REBUILD.md 8). Straight lines only: Google is never
// asked from here. Private programmes are left out of a day's way, so the works of a message never
// tell where a private programme is.

export interface NearWork {
  id: string;
  name: string;
  place: string | null;
  latitude: number | null;
  longitude: number | null;
  km: number;
  /** The way is long there: "about". */
  approx: boolean;
  /** Paise. */
  amount: number;
  spent: number;
  stage: string | null;
  officer: string | null;
}

export interface WaySettings {
  radiusKm: number;
  includeFinished: boolean;
}

export async function waySettings(): Promise<WaySettings> {
  const [km, finished] = await Promise.all([getSetting("alerts.wayKm"), getSetting("alerts.wayFinished")]);
  return { radiusKm: km && /^\d{1,3}$/.test(km) && Number(km) >= 1 && Number(km) <= 300 ? Number(km) : DEFAULT_RADIUS_KM, includeFinished: finished === "1" };
}

/** Works within the distance of these ways (each a list of places in time order), nearest first. */
async function near(ways: readonly (readonly Point[])[], s: WaySettings, limit: number, without: ReadonlySet<string> = new Set()): Promise<{ works: NearWork[]; more: number }> {
  const points = ways.flat();
  if (!points.length) return { works: [], more: 0 };
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  // A little more than the distance, so that nothing at the edge is missed.
  const dLat = (s.radiusKm / 111) * 1.1;
  const widest = Math.min(85, Math.max(...lats.map(Math.abs)) + dLat);
  const dLng = dLat / Math.cos((widest * Math.PI) / 180);
  const rows = await prisma.work.findMany({
    where: {
      ...(without.size ? { id: { notIn: [...without] } } : {}),
      removedAt: null,
      category: { fund: { active: true } },
      latitude: { gte: Math.min(...lats) - dLat, lte: Math.max(...lats) + dLat },
      longitude: { gte: Math.min(...lngs) - dLng, lte: Math.max(...lngs) + dLng },
    },
    select: {
      id: true, name: true, place: true, latitude: true, longitude: true, sanctioned: true, spent: true,
      moves: { orderBy: [{ onDay: "desc" }, { createdAt: "desc" }], take: 1, select: { stage: { select: { name: true, mark: true } }, ...MOVE_OFFICERS } },
    },
    orderBy: { createdAt: "desc" },
    take: 2000,
  });
  const works = rows.map((w) => ({ ...w, finished: w.moves[0]?.stage.mark === "finished" || w.moves[0]?.stage.mark === "billPassed", removed: false }));
  const best = new Map<string, Found>();
  for (const way of ways) {
    for (const f of worksOnTheWay(works, way, s).found) {
      const b = best.get(f.id);
      if (!b || f.distanceKm < b.distanceKm) best.set(f.id, f);
    }
  }
  const byId = new Map(works.map((w) => [w.id, w]));
  const all = [...best.values()].sort((a, b) => a.distanceKm - b.distanceKm || a.detourKm - b.detourKm || (a.id < b.id ? -1 : 1));
  return {
    works: all.slice(0, limit).map((f) => {
      const w = byId.get(f.id)!;
      const m = w.moves[0];
      return { id: w.id, name: w.name, place: placeWords(w.place), latitude: w.latitude, longitude: w.longitude, km: f.distanceKm, approx: f.approx, amount: Number(w.sanctioned), spent: Number(w.spent), stage: m?.stage.name ?? null, officer: m ? officerNames(m) : null };
    }),
    more: Math.max(0, all.length - limit),
  };
}

const NEAR_LIMIT = 20;

/** The works close to one place (the programme page). */
export async function worksNearPlace(p: { latitude: number | null; longitude: number | null }) {
  if (!hasPosition(p)) return { works: [], more: 0 };
  return near([[p]], await waySettings(), NEAR_LIMIT);
}

const LIVE = { status: { in: ["planned", "attended"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };

/** An extra list on a page: when it cannot be read, the page opens without it. */
export const orNone = <T>(list: Promise<T>): Promise<T | null> =>
  list.catch((err) => {
    console.error("Works nearby not read:", err instanceof Error ? err.message : err);
    return null;
  });

/**
 * The places of an IST day in time order. A flight or train starts a new part: nobody stops at a
 * work under a flight, on the way there or back. A private programme gives only that break, never
 * its place, and a starting place where a private one was is left out too. `travel`: the places are far enough apart, from each other or from the last
 * programme of the days before.
 */
async function wayOfDay(day: string): Promise<{ ways: Point[][]; travel: boolean }> {
  const { start, end } = istDayRange(day);
  const place = { select: { latitude: true, longitude: true } } as const;
  const since = new Date(start.getTime() - 3 * 86_400_000);
  const [start0, rows, before, hidden, tickets] = await Promise.all([
    startOf(day),
    prisma.programme.findMany({ where: { ...LIVE, startsAt: { gte: start, lt: end } }, orderBy: [{ startsAt: "asc" }, { id: "asc" }], select: { kind: true, startsAt: true, reachAt: true, endsAt: true, place, trip: { select: { fromPlace: place, legs: { select: { departsAt: true } } } } } }),
    prisma.programme.findFirst({ where: { ...LIVE, kind: { not: "private" }, startsAt: { gte: since, lt: start }, place: { latitude: { not: null } } }, orderBy: { startsAt: "desc" }, select: { place } }),
    prisma.programme.findMany({ where: { kind: "private", startsAt: { gte: since, lt: end }, place: { latitude: { not: null } } }, select: { place }, take: 200 }),
    ticketsOf(day),
  ]);
  const isHidden = (p: Point) => hidden.some((h) => hasPosition(h.place) && haversineKm(h.place, p) < SAME_PLACE_KM);
  const ways: Point[][] = [[]];
  const all: Point[] = [];
  const tooFar = (a: Point, b: Point) => (estimateTravel({ from: a, to: b, own: null })?.minutes ?? 0) >= FAR_ROAD_MIN;
  const add = (p: { latitude: number | null; longitude: number | null } | null | undefined) => {
    if (!hasPosition(p)) return;
    // Too far by car: they fly or take a train, also while no ticket is typed yet.
    const last = ways.at(-1)!.at(-1);
    if (last && tooFar(last, p)) ways.push([]);
    ways[ways.length - 1].push(p);
    all.push(p);
  };
  let first = true;
  let byAir = false;
  let home: Point | null = null;
  let since0 = start;
  for (const r of [...rows].sort((a, b) => dueAt(a).getTime() - dueAt(b).getTime())) {
    const legs = r.trip?.legs ?? [];
    const open = r.kind !== "private";
    const from = r.trip?.fromPlace ?? start0?.place;
    const flown = legs.some((l) => l.departsAt < dueAt(r)) || tickets.some((t) => t >= since0 && t < dueAt(r));
    byAir ||= flown;
    // From where the day starts they go by road, or that place is on no way at all: a work beside the house is not
    // on the way of a flight to Delhi (owner, 28 Dec 2026).
    if (open && first && hasPosition(from) && !isHidden(from)) {
      if (byAir || (hasPosition(r.place) && tooFar(from, r.place))) all.push(from);
      else {
        add(from);
        home = from;
      }
    }
    // Its own ticket, or one that hangs on another programme or on none.
    if (flown) ways.push([]);
    since0 = dueAt(r);
    if (open) add(r.place);
    if (legs.some((l) => l.departsAt >= r.endsAt)) ways.push([]);
    if (open) first = false;
  }
  // Where the night was spent says it better than the last programme before it.
  const from = !hasPosition(start0?.place) && hasPosition(before?.place) ? [before.place, ...all] : all;
  // A starting place that leads to no place by road is on no way either.
  return { ways: ways.filter((w) => w.length && !(w.length === 1 && w[0] === home)), travel: all.length > 0 && (isTravelDay(all) || isTravelDay(from)) };
}

/** The works on the way of a day; empty when it is not a day of travel. */
export async function worksOfDay(day: string, limit = NEAR_LIMIT, without?: ReadonlySet<string>) {
  const { ways, travel } = await wayOfDay(day);
  return travel ? near(ways, await waySettings(), limit, without) : { works: [], more: 0 };
}

/** The people of that day's trips; a private programme's trip counts for nobody. */
export async function peopleOnTheWay(db: Pick<typeof prisma, "trip">, day: string): Promise<{ drivers: string[]; along: string[] }> {
  const { start, end } = istDayRange(day);
  const trips = await db.trip.findMany({ where: { programme: { ...LIVE, kind: { not: "private" }, startsAt: { gte: start, lt: end } } }, select: { driverId: true, people: { select: { personId: true } } } });
  return { drivers: trips.flatMap((t) => (t.driverId ? [t.driverId] : [])), along: trips.flatMap((t) => t.people.map((p) => p.personId)) };
}

/** Nobody reads a new message about tomorrow after this. */
const LAST_EVENING = "21:00";
/**
 * The one message of a travel day, about works where there is time to stop (owner, 27 Dec 2026): the evening
 * before at six, else, for a day filled in later, at eight in the morning. What is on for today and for
 * tomorrow; not fresh = nothing new is made, but an open one stays.
 */
export async function dueOnTheWay(now: Date): Promise<Due[]> {
  const today = istDateKey(now);
  const out: Due[] = [];
  const of = async (day: string, sendFrom: Date, fresh: boolean) => {
    const room = await dayRoom(day, now);
    const { works, more } = await worksOfDay(day, NEAR_LIMIT, await notOffered(prisma, day));
    const fit = works.flatMap((w) => {
      const [s] = room(w);
      return s ? [{ ...w, ...s }] : [];
    });
    if (fit.length) out.push({ key: onTheWayKey(day), kind: "onTheWay", facts: wayFacts(day, fit.slice(0, MESSAGE_LIMIT), Math.max(0, fit.length - MESSAGE_LIMIT) + (fit.length > MESSAGE_LIMIT ? more : 0)), sendFrom, expiresAt: at(day, "20:00"), fresh });
  };
  if (now < at(today, "20:00")) await of(today, at(today, MORNING), now >= at(today, MORNING) && now < at(today, "12:00"));
  if (now >= at(today, EVENING)) await of(addDaysKey(today, 1), at(today, EVENING), now < at(today, LAST_EVENING));
  return out;
}
