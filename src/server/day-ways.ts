import "server-only";
import type { DayAnalysis } from "@/lib/conflicts";
import { clashesOf, type DayClash } from "@/lib/day-clash";
import { prisma } from "@/lib/db";
import { dueAt } from "@/lib/programme-rules";
import { pairKey, routePair } from "@/lib/road-route";
import type { StayKind } from "@/lib/stay-rules";
import { estimateTravel, type Point } from "@/lib/travel-estimate";
import { BUFFER_MIN, dayAnalysis } from "@/server/programme-plan";
import { askRoadsLater, keptRoads } from "@/server/road-routes";
import { getBases, startOf } from "@/server/stays";

// The way to every programme of a day (DECISIONS 31): from where, when to leave, how far. The same
// figures as on the programme's own page and in the clash check.

export interface Way {
  /** From another programme (`name` = its title, null = a private one), a place, or a home or office (`name` = the one given to it). */
  from: "programme" | "place" | StayKind;
  name: string | null;
  leaveBy: Date | null;
  minutes: number | null;
  km: number | null;
  own: boolean;
}

type Spot = { latitude: number | null; longitude: number | null } | null | undefined;
export const pointOf = (p: Spot): Point | null => (p && p.latitude !== null && p.longitude !== null ? { latitude: p.latitude, longitude: p.longitude } : null);

/** The way to the first programme of a day, from a place. */
export async function firstWay(from: Spot, to: Spot, due: Date, trip: { ownKm: number | null; ownMinutes: number | null } | null): Promise<{ minutes: number | null; km: number | null; leaveBy: Date | null }> {
  const a = pointOf(from);
  const b = pointOf(to);
  const own = trip && (trip.ownKm !== null || trip.ownMinutes !== null) ? { distanceKm: trip.ownKm, minutes: trip.ownMinutes } : null;
  const pair = a && b ? routePair(a, b) : null;
  const kept = a && b && !own ? await keptRoads(prisma, [{ from: a, to: b }]) : null;
  if (kept) askRoadsLater(kept.missing);
  const e = estimateTravel({ from: a, to: b, own, road: pair ? kept?.roads.get(pairKey(pair)) : null });
  const minutes = e?.minutes ?? null;
  return { minutes, km: e?.roadKm ?? null, leaveBy: minutes !== null ? new Date(due.getTime() - (minutes + BUFFER_MIN) * 60_000) : null };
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
    select: { id: true, title: true, kind: true, startsAt: true, reachAt: true, place: spot, trip: { select: { ownKm: true, ownMinutes: true, fromPlace: spot, legs: { select: { departsAt: true } } } } },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const [start, bases] = await Promise.all([startOf(date), getBases()]);
  const out = new Map<string, Way>();
  for (const p of day.programmes) {
    const r = byId.get(p.id);
    if (!r || r.kind === "private" || r.trip?.legs.some((l) => l.departsAt < dueAt(r))) continue;
    const own = !!r.trip && (r.trip.ownKm !== null || r.trip.ownMinutes !== null);
    const gap = day.gaps.find((g) => g.toId === p.id);
    if (gap) {
      const before = byId.get(gap.fromId);
      const secret = !before || before.kind === "private";
      out.set(p.id, { from: "programme", name: secret ? null : before.title, leaveBy: gap.leaveBy, minutes: secret ? null : gap.travelMinutes, km: secret ? null : (gap.estimate?.roadKm ?? null), own });
      continue;
    }
    const at = r.trip?.fromPlace ?? start?.place;
    if (!at && !own) continue;
    const w = await firstWay(at, r.place, dueAt(r), r.trip);
    const chosen = r.trip?.fromPlace;
    const base = chosen ? bases?.all.find((b) => b.place.id === chosen.id) : null;
    const from = !chosen ? (start?.kind ?? "place") : (base?.kind ?? "place");
    const name = !chosen ? (start?.name ?? null) : base ? base.label || null : chosen.name;
    out.set(p.id, { from, name, own, ...w });
  }
  return out;
}
