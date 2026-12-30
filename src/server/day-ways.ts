import "server-only";
import type { DayAnalysis } from "@/lib/conflicts";
import { clashesOf, type DayClash } from "@/lib/day-clash";
import { prisma } from "@/lib/db";
import { dueAt } from "@/lib/programme-rules";
import { pairKey, routePair } from "@/lib/road-route";
import type { StartKind } from "@/lib/stay-rules";
import { FAR_ROAD_MIN } from "@/lib/conflicts";
import { roadKey, sameRoad } from "@/lib/trip-rules";
import { BREAK, breakOf, breakShort, leaveWithBreak, type Break } from "@/lib/trip-break";
import { estimateTravel, type Point } from "@/lib/travel-estimate";
import { BUFFER_MIN, cameByTicket, dayAnalysis } from "@/server/programme-plan";
import { askRoadsLater, keptRoads } from "@/server/road-routes";
import { getBases, startOf } from "@/server/stays";

// The way to every programme of a day (DECISIONS 31): from where, when to leave, how far. The same
// figures as on the programme's own page and in the clash check.

export interface Way {
  /** From another programme (`name` = its title, null = a private one), a place, or a home or office (`name` = the one given to it). */
  from: "programme" | "place" | StartKind;
  name: string | null;
  /** Not said after a private one: it would tell how far away that was (DECISIONS 131). */
  leaveBy: Date | null;
  minutes: number | null;
  km: number | null;
  own: boolean;
  /** They have left from the programme before it already. */
  gone: Date | null;
  /** Too far by car and no flight or train yet. */
  far: boolean;
  /** The office said so many minutes are enough at the programme before it: until when, and which one. */
  said: { id: string; title: string; minutes: number; until: Date } | null;
  /** A break on the way there, and so many minutes too few for it. */
  pause: Break | null;
  short: number;
  /** Of the trip, for the break's form. */
  version: number;
}

type Spot = { latitude: number | null; longitude: number | null } | null | undefined;
export const pointOf = (p: Spot): Point | null => (p && p.latitude !== null && p.longitude !== null ? { latitude: p.latitude, longitude: p.longitude } : null);

type Own = { ownKm: number | null; ownMinutes: number | null };
/** The office's own km and minutes of a trip, while they are for this road (UPDATE8, A6). */
export const ownHere = (trip: (Own & { ownRoad: string | null }) | null | undefined, beforeId: string | null, fromPlaceId: string | null | undefined, toPlaceId: string | null): Own | null =>
  trip && (trip.ownKm !== null || trip.ownMinutes !== null) && sameRoad(trip.ownRoad, roadKey(beforeId, fromPlaceId || null, toPlaceId)) ? trip : null;

/** The way to the first programme of a day, from a place. `trip`: only figures that are for this road. */
export async function firstWay(from: Spot, to: Spot, due: Date, trip: Own | null): Promise<{ minutes: number | null; km: number | null; leaveBy: Date | null; far: boolean; ticket: boolean }> {
  const a = pointOf(from);
  const b = pointOf(to);
  const own = trip && (trip.ownKm !== null || trip.ownMinutes !== null) ? { distanceKm: trip.ownKm, minutes: trip.ownMinutes } : null;
  const pair = a && b ? routePair(a, b) : null;
  const kept = a && b && !own ? await keptRoads(prisma, [{ from: a, to: b }]) : null;
  if (kept) askRoadsLater(kept.missing);
  const e = estimateTravel({ from: a, to: b, own, road: pair ? kept?.roads.get(pairKey(pair)) : null });
  const minutes = e?.minutes ?? null;
  const far = !own && minutes !== null && minutes >= FAR_ROAD_MIN;
  // A flight or train of that day answers it, whatever programme it hangs on.
  const by = far && b ? await cameByTicket(prisma, due, b) : null;
  if (by) return { minutes: null, km: null, far: false, leaveBy: null, ticket: by === "open" };
  return { minutes, km: e?.roadKm ?? null, far, ticket: false, leaveBy: minutes !== null && !far ? new Date(due.getTime() - (minutes + BUFFER_MIN) * 60_000) : null };
}

const spot = { select: { id: true, name: true, latitude: true, longitude: true } } as const;

/** The ways of a day, and the programmes that cannot be reached in time (the red mark). */
export async function dayLine(date: string): Promise<{ ways: Map<string, Way>; clashes: Map<string, DayClash> }> {
  const day = await dayAnalysis(prisma, date);
  return { ways: await waysOf(date, day), clashes: clashesOf(day) };
}

/** Only the ways (the morning sheet). */
export const dayWays = async (date: string) => (await dayLine(date)).ways;

/** By programme id. One reached by flight or train has its own times, and a private one says nothing: both are left out. */
async function waysOf(date: string, day: DayAnalysis): Promise<Map<string, Way>> {
  const rows = await prisma.programme.findMany({
    where: { id: { in: day.programmes.map((p) => p.id) } },
    select: { id: true, title: true, kind: true, startsAt: true, reachAt: true, overAt: true, place: spot, trip: { select: { version: true, ownKm: true, ownMinutes: true, ownRoad: true, ...BREAK, fromPlace: spot, legs: { select: { departsAt: true } } } } },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const [start, bases] = await Promise.all([startOf(date), getBases()]);
  const out = new Map<string, Way>();
  for (const p of day.programmes) {
    const r = byId.get(p.id);
    if (!r || r.kind === "private" || r.trip?.legs.some((l) => l.departsAt < dueAt(r))) continue;
    const gap = day.gaps.find((g) => g.toId === p.id);
    // By a ticket that hangs on another programme or on none: its own line says it.
    if (gap?.journeyId) continue;
    if (gap) {
      const before = byId.get(gap.fromId);
      const secret = !before || before.kind === "private";
      const a = day.programmes.find((x) => x.id === gap.fromId);
      const said = a?.endSaid && !secret && gap.status !== "conflict" ? { id: a.id, title: a.title, until: a.officialEnd, minutes: Math.round((a.officialEnd.getTime() - (a.begins ?? a.start).getTime()) / 60_000) } : null;
      const pause = breakOf(r.trip);
      out.set(p.id, { version: r.trip?.version ?? 0, pause, short: secret ? 0 : breakShort(pause, gap.availableMinutes, gap.travelMinutes), from: "programme", name: secret ? null : before.title, gone: secret ? null : before.overAt, leaveBy: secret && gap.estimate?.source !== "own" ? null : leaveWithBreak(gap.leaveBy, pause, a?.officialEnd ?? null), minutes: secret ? null : gap.travelMinutes, km: secret ? null : (gap.estimate?.roadKm ?? null), own: gap.estimate?.source === "own", far: !secret && gap.far, said });
      continue;
    }
    const at = r.trip?.fromPlace ?? start?.place;
    const own = ownHere(r.trip, null, at?.id, r.place?.id ?? null);
    if (!at && !own) continue;
    const { ticket, ...w } = await firstWay(at, r.place, dueAt(r), own);
    if (ticket) continue;
    const chosen = r.trip?.fromPlace;
    const base = chosen ? bases?.all.find((b) => b.place.id === chosen.id) : null;
    const from = !chosen ? (start?.kind ?? "place") : (base?.kind ?? "place");
    const name = !chosen ? (start?.name ?? null) : base ? base.label || null : chosen.name;
    const pause = breakOf(r.trip);
    out.set(p.id, { from, name, own: !!own, said: null, gone: null, ...w, leaveBy: leaveWithBreak(w.leaveBy, pause, null), pause, short: 0, version: r.trip?.version ?? 0 });
  }
  return out;
}
