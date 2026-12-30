import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { dmy, fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { dictionaryFor } from "@/i18n/server";
import { analyseDay, beforeIndex, FAR_ROAD_MIN, gapKey, withEntry, type DayAnalysis, type PlanJourney, type PlanProgramme } from "@/lib/conflicts";
import { clashesOf, type DayClash } from "@/lib/day-clash";
import { isSitting } from "@/lib/kinds";
import { legJourneys, roadKey, sameRoad } from "@/lib/trip-rules";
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
  kind?: string;
  startsAt: Date;
  reachAt: Date | null;
  endsAt: Date;
  endSaid?: boolean;
  overAt?: Date | null;
  placeId: string | null;
}

interface Row {
  id: string;
  title: string;
  kind: string;
  startsAt: Date;
  reachAt: Date | null;
  endsAt: Date;
  endSaid: boolean;
  /** They have left from there: that is its end. */
  overAt: Date | null;
  status: string;
  placeId: string | null;
  place: { name: string; latitude: number | null; longitude: number | null } | null;
  /** The office's own km and minutes for the trip to it (they win over the estimate). */
  trip?: { ownKm: number | null; ownMinutes: number | null; ownRoad: string | null; arrivedAt: Date | null; legs?: TimedLeg[] } | null;
}

const SPOT = { select: { name: true, latitude: true, longitude: true } } as const;
const TRIP = { select: { ownKm: true, ownMinutes: true, ownRoad: true, arrivedAt: true, legs: { select: LEG_ENDS } } } as const;
const DAY = 86_400_000;
/** The last programme before a day, and the first one after it, are looked for within so many days: no road is longer. */
const LOOK = 4 * DAY;

const point = (r: Row) => (r.place && r.place.latitude !== null && r.place.longitude !== null ? { latitude: r.place.latitude, longitude: r.place.longitude } : null);

/** The programmes on the schedule between two times (invitations still open or declined are left out). */
function rowsBetween(db: Db, start: Date, end: Date, without?: string): Promise<Row[]> {
  return db.programme.findMany({
    where: {
      startsAt: { lt: end },
      endsAt: { gt: start },
      OR: [{ invitation: null }, { invitation: "accepted" }],
      ...(without ? { id: { not: without } } : {}),
    },
    select: { id: true, title: true, kind: true, startsAt: true, reachAt: true, endsAt: true, endSaid: true, overAt: true, status: true, placeId: true, place: SPOT, trip: TRIP },
    orderBy: { startsAt: "asc" },
  });
}

/** The flights and trains between two times, whatever they hang on: each may be how they came. */
const legsBetween = async (db: Db, start: Date, end: Date): Promise<LooseLeg[]> =>
  (await db.tripLeg.findMany({ where: { cancelledAt: null, mode: { in: ["flight", "train"] }, departsAt: { gte: start, lt: end } }, select: { ...LEG_ENDS, trip: { select: { programme: { select: { kind: true } } } } }, orderBy: { departsAt: "asc" }, take: 200 })).map(({ trip, ...l }) => ({ ...l, secret: trip?.programme.kind === "private" }));

/** `secret`: of a private programme. Its times are never said at another one; the way there is only "not known" then. */
interface LooseLeg extends TimedLeg {
  secret?: boolean;
}

const LIVE_OUT = new Set(["cancelled", "postponed", "missed"]);
const endOf = (r: Row) => r.overAt ?? r.endsAt;
/** The office's own figures, while they are for this road. */
const ownOf = (r: Row, before: Row) => (r.trip && (r.trip.ownKm !== null || r.trip.ownMinutes !== null) && sameRoad(r.trip.ownRoad, roadKey(before.id, before.placeId, r.placeId)) ? { distanceKm: r.trip.ownKm, minutes: r.trip.ownMinutes } : null);

/** By the time the member has to be there: that is what the travel is worked out for. */
const byDue = (a: Row, b: Row) => dueAt(a).getTime() - dueAt(b).getTime();

/** Live programmes in time order, each with the one they come from (the one before it that ends last). */
function chain(rows: Row[]): { r: Row; before: Row | null }[] {
  const live = [...rows].sort(byDue).filter((r) => !LIVE_OUT.has(r.status));
  const ends = live.map(endOf);
  return live.map((r, i) => ({ r, before: i ? live[beforeIndex(ends, i)] : null }));
}

/** A day's own programmes, the last one before its first, and the flights and trains between the two. */
interface Part {
  rows: Row[];
  last: Row | null;
  between: LooseLeg[];
  /** The day's flights and trains, whatever they hang on. */
  legs: LooseLeg[];
}
function partOf(all: Row[], legs: LooseLeg[], start: Date, end: Date): Part {
  // One that began the evening before and went on past midnight is the last one of that day, not of this.
  const rows = all.filter((r) => r.startsAt < end && r.startsAt >= start);
  const first = chain(rows)[0]?.r;
  const mine = legs.filter((l) => l.departsAt >= start && l.departsAt < end);
  if (!first) return { rows, last: null, between: [], legs: mine };
  const due = dueAt(first);
  const last = all.filter((r) => !rows.includes(r) && !LIVE_OUT.has(r.status) && r.startsAt < start).reduce<Row | null>((m, r) => (!m || endOf(r) >= endOf(m) ? r : m), null);
  // Its own ticket is checked with the day itself.
  if (!last || first.trip?.legs?.some((l) => l.departsAt < due)) return { rows, last: null, between: [], legs: mine };
  return { rows, last, legs: mine, between: legs.filter((l) => l.departsAt > last.startsAt && l.departsAt < due) };
}

/** How they come from `before` to `r`: its own tickets, else one between the two that hangs on another programme or on none. */
function legsTo(r: Row, before: Row | null, legs: LooseLeg[]): { own: boolean; legs: LooseLeg[] } {
  const due = dueAt(r);
  const own = (r.trip?.legs ?? []).filter((l) => l.departsAt < due);
  return own.length || !before ? { own: true, legs: own } : { own: false, legs: legs.filter((l) => l.departsAt > before.startsAt && l.departsAt < due) };
}
/** A ticket to somewhere far from there is not how they come. */
const leadsThere = (legs: { after?: number }[]) => !legs.some((l) => (l.after ?? 0) >= FAR_ROAD_MIN);

interface Known {
  roads: RoadAnswers;
  times: StationTimes;
}
/** Google road answers kept for the gaps of these days; the ones still missing are asked later. */
async function roadsFor(db: Db, parts: Part[], ask = true): Promise<Known> {
  const [{ roads, missing }, times] = await Promise.all([keptRoads(db, parts.flatMap(pairsOf)), stationTimes(db)]);
  if (ask) askRoadsLater(missing);
  return { roads, times };
}

function pairsOf({ rows, last, between, legs: loose }: Part): { from: Point; to: Point }[] {
  const pairs: { from: Point; to: Point }[] = [];
  for (const { r, before } of chain(rows)) {
    const from = before ? point(before) : null;
    const to = point(r);
    pairs.push(...legPairs(legsTo(r, before, loose).legs, from, to), ...legPairs((r.trip?.legs ?? []).filter((l) => l.departsAt >= r.endsAt), to, null));
    if (from && to && !ownOf(r, before!)) pairs.push({ from, to });
    if (!before && last) {
      const a = point(last);
      if (between.length) pairs.push(...legPairs(between, a, to));
      else if (a && to) pairs.push({ from: a, to });
    }
  }
  return pairs;
}

const planOf = (r: Row): PlanProgramme => ({
  id: r.id,
  title: r.title,
  kind: r.kind,
  start: dueAt(r),
  begins: r.reachAt && r.reachAt > r.startsAt ? r.reachAt : r.startsAt,
  officialEnd: endOf(r),
  expectedEnd: null,
  fixedEnd: r.overAt !== null || isSitting(r.kind),
  endSaid: r.endSaid && r.overAt === null,
  there: !!r.trip?.arrivedAt,
  venueId: r.placeId,
  venueName: r.place?.name ?? null,
  status: planStatus(r.status),
});

function roadOf(a: Row, b: Row, roads: RoadAnswers, own: ReturnType<typeof ownOf>): TravelEstimate | null {
  const from = point(a);
  const to = point(b);
  const pair = from && to ? routePair(from, to) : null;
  return estimateTravel({ from, to, own, road: pair ? roads.get(pairKey(pair)) : null });
}

function analyse({ rows, last, between, legs: loose }: Part, { roads, times }: Known): DayAnalysis {
  const plan = [...rows].sort(byDue).map(planOf);
  const estimates: Record<string, TravelEstimate> = {};
  // Flight and train legs are planned journeys: their own times count, not an estimate.
  const journeys: PlanJourney[] = [];
  const live = chain(rows);
  for (const { r, before } of live) {
    const to = legsTo(r, before, loose);
    const secret = !to.own && to.legs.some((l) => l.secret);
    const e = before && !secret && roadOf(before, r, roads, ownOf(r, before));
    if (e) estimates[gapKey(before!.id, r.id)] = e;
    const come = withRoads(secret ? [] : to.legs, before && point(before), point(r), times, roads);
    const legs = [...(to.own || leadsThere(come) ? come : []), ...withRoads((r.trip?.legs ?? []).filter((l) => l.departsAt >= r.endsAt), point(r), null, times, roads)];
    if (legs.length) journeys.push(...legJourneys({ id: r.id, startsAt: dueAt(r), endsAt: r.endsAt }, before?.id ?? null, legs));
  }
  const day = analyseDay(plan, journeys, BUFFER_MIN, estimates);
  if (!last || !live.length || between.some((l) => l.secret)) return day;
  const first = live[0].r;
  const come = withRoads(between, point(last), point(first), times, roads);
  const way = !leadsThere(come) ? [] : legJourneys({ id: first.id, startsAt: dueAt(first), endsAt: first.endsAt }, last.id, come);
  return withEntry(day, planOf(last), way, BUFFER_MIN, roadOf(last, first, roads, null));
}

async function partFor(db: Db, dateKey: string): Promise<Part> {
  const { start, end } = istDayRange(dateKey);
  const since = new Date(start.getTime() - LOOK);
  const [all, legs] = await Promise.all([rowsBetween(db, since, end), legsBetween(db, since, end)]);
  return partOf(all, legs, start, end);
}

/**
 * The first programme of a day is too far by car: is there a flight or train to it, on another programme or on
 * none, since the day before? "secret": of a private one, so how they come is not said.
 */
export async function cameByTicket(db: Db, due: Date, to: Point): Promise<"open" | "secret" | null> {
  const legs = (await legsBetween(db, new Date(istDayRange(istDateKey(due)).start.getTime() - DAY), due)).filter((l) => l.arrivesAt <= due);
  const last = legs.reduce<LooseLeg | null>((m, l) => (!m || l.arrivesAt > m.arrivesAt ? l : m), null);
  if (!last || !leadsThere(withRoads([last], null, to, await stationTimes(db), new Map()))) return null;
  return last.secret ? "secret" : "open";
}

/** The day as it stands. */
export async function dayAnalysis(db: Db, dateKey: string): Promise<DayAnalysis> {
  const part = await partFor(db, dateKey);
  return analyse(part, await roadsFor(db, [part]));
}

/** The programme they come from on its own day (null: it is the first), for the road the typed km belong to. */
export async function programmeBefore(db: Db, id: string, dateKey: string): Promise<{ id: string; placeId: string | null } | null> {
  const { start, end } = istDayRange(dateKey);
  const before = chain((await rowsBetween(db, start, end)).filter((r) => r.startsAt >= start)).find((x) => x.r.id === id)?.before;
  return before ? { id: before.id, placeId: before.placeId } : null;
}

/**
 * The programmes of many days (the month) that cannot be reached in time, by id. Read at one go, with
 * the roads that are known already: opening a month never asks Google for one.
 */
export async function clashesOfDays(db: Db, days: readonly string[]): Promise<Map<string, DayClash>> {
  const out = new Map<string, DayClash>();
  if (!days.length) return out;
  const since = new Date(istDayRange(days[0]).start.getTime() - LOOK);
  const until = istDayRange(days[days.length - 1]).end;
  const [all, legs] = await Promise.all([rowsBetween(db, since, until), legsBetween(db, since, until)]);
  const parts = days
    .map((d) => istDayRange(d))
    .map(({ start, end }) => partOf(all, legs, start, end))
    .filter((p) => p.rows.length > 0);
  const known = await roadsFor(db, parts, false);
  for (const part of parts) for (const [id, c] of clashesOf(analyse(part, known))) out.set(id, c);
  return out;
}

const NEW = "00000000-0000-0000-0000-000000000000";

/** The day of a new or changed programme with it in place, and the next day with programmes when it is the last one before that. */
async function daysWith(db: Db, c: Candidate, others: readonly Candidate[] = [], said?: { id: string; until: Date }, without: readonly string[] = []): Promise<DayAnalysis[]> {
  const { start, end } = istDayRange(istDateKey(c.startsAt));
  const [from, to] = [new Date(start.getTime() - LOOK), new Date(end.getTime() + LOOK)];
  const mine = [c, ...others];
  const [rows, legs, places, trip] = await Promise.all([
    rowsBetween(db, from, to, c.id),
    legsBetween(db, from, to),
    db.place.findMany({ where: { id: { in: mine.flatMap((x) => x.placeId ?? []) } }, select: { id: true, ...SPOT.select } }),
    db.trip.findUnique({ where: { programmeId: c.id }, ...TRIP }),
  ]);
  const placed = new Map(places.map((p) => [p.id, p]));
  const all = rows.filter((r) => !without.includes(r.id));
  for (const [i, x] of mine.entries()) all.push({ id: i ? `${NEW}${i}` : x.id, title: x.title, kind: x.kind ?? "official", startsAt: x.startsAt, reachAt: x.reachAt, endsAt: x.endsAt, endSaid: x.endSaid ?? false, overAt: x.overAt ?? null, status: "planned", placeId: x.placeId, place: x.placeId ? (placed.get(x.placeId) ?? null) : null, trip: i || !trip ? null : { ...trip, arrivedAt: null } });
  const shorter = said && all.find((r) => r.id === said.id);
  if (shorter) Object.assign(shorter, { endsAt: said.until, endSaid: true });
  const parts = [partOf(all, legs, start, end)];
  const next = chain(all.filter((r) => r.startsAt >= end))[0]?.r;
  if (next) {
    const day = istDayRange(istDateKey(next.startsAt));
    const part = partOf(all, legs, day.start, day.end);
    // Of the day after only the way into it is this one's business.
    if (part.last?.id === c.id) parts.push(part);
  }
  const known = await roadsFor(db, parts);
  return parts.map((p) => analyse(p, known));
}

export interface ClashCheck {
  /** One-line titles in the person's language. A private one keeps its name to itself. */
  lines: string[];
  /** The one that would fit if they stayed shorter at the programme before it. */
  enough: (DayClash & { fromId: string; leaveAt: Date; names: [string, string] }) | null;
}

/** Clashes a new or changed programme would make. `others`: added in the same go. `far`: also say that it is too far by car. `said`: as if they left that one then. `without`: those that go or move in the same go. */
export async function clashCheck(db: Db, c: Candidate, locale: Locale, opts: { others?: readonly Candidate[]; without?: readonly string[]; far?: boolean; said?: { id: string; until: Date }; now?: Date } = {}): Promise<ClashCheck> {
  const words = dictionaryFor(locale).prog;
  const busy = words.privateBusy;
  const lines = new Set<string>();
  let enough: ClashCheck["enough"] = null;
  for (const day of await daysWith(db, c, opts.others, opts.said, opts.without)) {
    const covered = [...day.programmes, ...(day.entry ? [day.entry.from] : [])].filter((p) => p.kind === "private");
    const hidden = new Set(covered.map((p) => p.id));
    const secret = new Set(covered.map((p) => p.title));
    const name = (t: string | undefined) => (t !== undefined && secret.has(t) ? busy : t);
    for (const i of day.issues) {
      if (i.severity !== "critical" || !i.programmeIds.includes(c.id) || (opts.far === false && i.facts.far)) continue;
      // With another private one no hours and no distance: together with a place that is known they would tell where that one is.
      if (i.programmeIds.some((id) => id !== c.id && hidden.has(id))) {
        lines.add(dictionaryFor(locale).gapMark.tight);
        continue;
      }
      const line = issueText({ ...i, facts: { ...i.facts, a: name(i.facts.a), b: name(i.facts.b) } }, locale).title;
      // The one on the evening before is not on the page they look at: named with its day.
      const from = day.entry && i.programmeIds.includes(day.entry.from.id) && !i.facts.far ? day.entry.from : null;
      lines.add(from && from.kind !== "private" ? fmt(words.clashAfter, { line, title: from.title, day: dmy(istDateKey(from.start)) }) : line);
    }
    for (const x of clashesOf(day).values()) if (!enough && x.ask && x.fromId && x.leaveAt && x.leaveAt > (opts.now ?? new Date()) && (x.toId === c.id || x.fromId === c.id) && ![x.fromId, x.toId].some((id) => id !== c.id && hidden.has(id))) enough = { ...x, fromId: x.fromId, leaveAt: x.leaveAt, names: [x.from?.title ?? "", day.programmes.find((p) => p.id === x.toId)?.title ?? ""] };
  }
  return { lines: [...lines], enough };
}

export const clashLines = async (db: Db, c: Candidate, locale: Locale, opts?: Parameters<typeof clashCheck>[3]): Promise<string[]> => (await clashCheck(db, c, locale, opts)).lines;

/** For an invitation still to decide: the titles it would clash with (shown on its card); null for a private one. */
export async function clashTitles(db: Db, c: Candidate): Promise<(string | null)[]> {
  const others = new Map<string, string | null>();
  for (const day of await daysWith(db, c)) {
    const byId = new Map([...day.programmes, ...(day.entry ? [day.entry.from] : [])].map((p) => [p.id, p]));
    for (const i of day.issues) if (i.severity === "critical" && i.programmeIds.includes(c.id)) for (const id of i.programmeIds) if (id !== c.id) others.set(id, byId.get(id)?.kind === "private" ? null : (byId.get(id)?.title ?? null));
  }
  return [...others.values()];
}
