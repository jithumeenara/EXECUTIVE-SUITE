import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Locale } from "@/i18n/locale";
import { dictionaryFor } from "@/i18n/server";
import { analyseDay, gapKey, type DayAnalysis, type PlanJourney, type PlanProgramme } from "@/lib/conflicts";
import { clashesOf, type DayClash } from "@/lib/day-clash";
import { legJourneys } from "@/lib/trip-rules";
import { issueText } from "@/lib/issue-text";
import { dueAt, planStatus } from "@/lib/programme-rules";
import { istDateKey, istDayRange } from "@/lib/time";
import { pairKey, routePair } from "@/lib/road-route";
import { estimateTravel, type Point, type TravelEstimate } from "@/lib/travel-estimate";
import { askRoadsLater, keptRoads, type RoadAnswers } from "@/server/road-routes";
import { LEG_ENDS, legPairs, stationTimes, withRoads, type TimedLeg } from "@/server/station-times";
import type { StationTimes } from "@/lib/journey-rules";

// The clash check of one IST day (src/lib/conflicts.ts). Travel between two places on the map is
// an estimate by road; without a position the gap is "not known", never "fine". The check only
// reports: nothing is moved.

type Db = Prisma.TransactionClient;

/** Minutes kept free before a programme, on top of the travel. */
export const BUFFER_MIN = 15;

export interface Candidate {
  id: string;
  title: string;
  startsAt: Date;
  reachAt: Date | null;
  endsAt: Date;
  placeId: string | null;
}

interface Row {
  id: string;
  title: string;
  kind?: string;
  startsAt: Date;
  reachAt: Date | null;
  endsAt: Date;
  status: string;
  placeId: string | null;
  place: { name: string; latitude: number | null; longitude: number | null } | null;
  /** The office's own km and minutes for the trip to it (they win over the estimate). */
  trip?: { ownKm: number | null; ownMinutes: number | null; legs?: TimedLeg[] } | null;
}

const point = (r: Row) => (r.place && r.place.latitude !== null && r.place.longitude !== null ? { latitude: r.place.latitude, longitude: r.place.longitude } : null);

/** The programmes on the schedule that touch this IST day (invitations still open or declined are left out). */
function dayRows(db: Db, dateKey: string, without?: string): Promise<Row[]> {
  const { start, end } = istDayRange(dateKey);
  return rowsBetween(db, start, end, without);
}

function rowsBetween(db: Db, start: Date, end: Date, without?: string): Promise<Row[]> {
  return db.programme.findMany({
    where: {
      startsAt: { lt: end },
      endsAt: { gt: start },
      OR: [{ invitation: null }, { invitation: "accepted" }],
      ...(without ? { id: { not: without } } : {}),
    },
    select: {
      id: true,
      title: true,
      kind: true,
      startsAt: true,
      reachAt: true,
      endsAt: true,
      status: true,
      placeId: true,
      place: { select: { name: true, latitude: true, longitude: true } },
      trip: { select: { ownKm: true, ownMinutes: true, legs: { select: LEG_ENDS } } },
    },
    orderBy: { startsAt: "asc" },
  });
}

const LIVE_OUT = new Set(["cancelled", "postponed", "missed"]);
const ownOf = (r: Row) => (r.trip && (r.trip.ownKm !== null || r.trip.ownMinutes !== null) ? { distanceKm: r.trip.ownKm, minutes: r.trip.ownMinutes } : null);

/** By the time the member has to be there: that is what the travel is worked out for. */
const byDue = (a: Row, b: Row) => dueAt(a).getTime() - dueAt(b).getTime();

/** Consecutive live programmes in time order. */
function liveSorted(rows: Row[]): Row[] {
  return [...rows].sort(byDue).filter((r) => !LIVE_OUT.has(r.status));
}

interface Known {
  roads: RoadAnswers;
  times: StationTimes;
}
/** Google road answers kept for the gaps of the day; the ones still missing are asked later. */
async function roadsFor(db: Db, rows: Row[]): Promise<Known> {
  const [{ roads, missing }, times] = await Promise.all([keptRoads(db, pairsOf(rows)), stationTimes()]);
  askRoadsLater(missing);
  return { roads, times };
}

function pairsOf(rows: Row[]): { from: Point; to: Point }[] {
  const live = liveSorted(rows);
  const pairs: { from: Point; to: Point }[] = [];
  for (let i = 0; i < live.length; i++) {
    const from = i ? point(live[i - 1]) : null;
    const to = point(live[i]);
    const legs = live[i].trip?.legs ?? [];
    if (legs.length) {
      const due = dueAt(live[i]);
      pairs.push(...legPairs(legs.filter((l) => l.departsAt < due), from, to), ...legPairs(legs.filter((l) => l.departsAt >= live[i].endsAt), to, null));
    }
    if (from && to && !ownOf(live[i])) pairs.push({ from, to });
  }
  return pairs;
}

function analyse(rows: Row[], { roads, times }: Known): DayAnalysis {
  const sorted = [...rows].sort(byDue);
  const plan: PlanProgramme[] = sorted.map((r) => ({
    id: r.id,
    title: r.title,
    start: dueAt(r),
    officialEnd: r.endsAt,
    expectedEnd: null,
    venueId: r.placeId,
    venueName: r.place?.name ?? null,
    status: planStatus(r.status),
  }));
  const estimates: Record<string, TravelEstimate> = {};
  const live = liveSorted(rows);
  for (let i = 1; i < live.length; i++) {
    const a = live[i - 1];
    const b = live[i];
    const from = point(a);
    const to = point(b);
    const pair = from && to ? routePair(from, to) : null;
    const e = estimateTravel({ from, to, own: ownOf(b), road: pair ? roads.get(pairKey(pair)) : null });
    if (e) estimates[gapKey(a.id, b.id)] = e;
  }
  // Flight and train legs are planned journeys: their own times count, not an estimate.
  const journeys: PlanJourney[] = [];
  for (let i = 0; i < live.length; i++) {
    const r = live[i];
    if (!r.trip?.legs?.length) continue;
    const due = dueAt(r);
    const before = i > 0 ? live[i - 1] : null;
    const legs = [
      ...withRoads(r.trip.legs.filter((l) => l.departsAt < due), before && point(before), point(r), times, roads),
      ...withRoads(r.trip.legs.filter((l) => l.departsAt >= r.endsAt), point(r), null, times, roads),
    ];
    journeys.push(...legJourneys({ id: r.id, startsAt: due, endsAt: r.endsAt }, before?.id ?? null, legs));
  }
  return analyseDay(plan, journeys, BUFFER_MIN, estimates);
}

/** The day as it stands. */
export async function dayAnalysis(db: Db, dateKey: string): Promise<DayAnalysis> {
  const rows = await dayRows(db, dateKey);
  return analyse(rows, await roadsFor(db, rows));
}

/**
 * The programmes of many days (the month) that cannot be reached in time, by id. Read at one go, with
 * the roads that are known already: opening a month never asks Google for one.
 */
export async function clashesOfDays(db: Db, days: readonly string[]): Promise<Map<string, DayClash>> {
  const out = new Map<string, DayClash>();
  if (!days.length) return out;
  const all = await rowsBetween(db, istDayRange(days[0]).start, istDayRange(days[days.length - 1]).end);
  const parts = days
    .map((d) => istDayRange(d))
    .map(({ start, end }) => all.filter((r) => r.startsAt < end && r.endsAt > start))
    .filter((rows) => rows.length > 0);
  const [{ roads }, times] = await Promise.all([keptRoads(db, parts.flatMap(pairsOf)), stationTimes()]);
  for (const rows of parts) for (const [id, c] of clashesOf(analyse(rows, { roads, times }))) out.set(id, c);
  return out;
}

/** Clashes a new or changed programme would make, as one-line titles in the person's language. A private one keeps its name to itself. */
export async function clashLines(db: Db, c: Candidate, locale: Locale): Promise<string[]> {
  const busy = dictionaryFor(locale).prog.privateBusy;
  const rows = (await dayRows(db, istDateKey(c.startsAt), c.id)).map((r) => (r.kind === "private" ? { ...r, title: busy } : r));
  const place = c.placeId ? await db.place.findUnique({ where: { id: c.placeId }, select: { name: true, latitude: true, longitude: true } }) : null;
  const trip = await db.trip.findUnique({ where: { programmeId: c.id }, select: { ownKm: true, ownMinutes: true, legs: { select: LEG_ENDS } } });
  rows.push({ id: c.id, title: c.title, startsAt: c.startsAt, reachAt: c.reachAt, endsAt: c.endsAt, status: "planned", placeId: c.placeId, place, trip });
  const day = analyse(rows, await roadsFor(db, rows));
  const lines = day.issues.filter((i) => i.severity === "critical" && i.programmeIds.includes(c.id)).map((i) => issueText(i, locale).title);
  return [...new Set(lines)];
}

/** For an invitation still to decide: the titles it would clash with (shown on its card); null for a private one. */
export async function clashTitles(db: Db, c: Candidate): Promise<(string | null)[]> {
  const rows = await dayRows(db, istDateKey(c.startsAt), c.id);
  const place = c.placeId ? await db.place.findUnique({ where: { id: c.placeId }, select: { name: true, latitude: true, longitude: true } }) : null;
  const trip = await db.trip.findUnique({ where: { programmeId: c.id }, select: { ownKm: true, ownMinutes: true, legs: { select: LEG_ENDS } } });
  rows.push({ id: c.id, title: c.title, startsAt: c.startsAt, reachAt: c.reachAt, endsAt: c.endsAt, status: "planned", placeId: c.placeId, place, trip });
  const day = analyse(rows, await roadsFor(db, rows));
  const others = new Set<string>();
  for (const i of day.issues) if (i.severity === "critical" && i.programmeIds.includes(c.id)) for (const id of i.programmeIds) if (id !== c.id) others.add(id);
  return rows.filter((r) => others.has(r.id)).map((r) => (r.kind === "private" ? null : r.title));
}
