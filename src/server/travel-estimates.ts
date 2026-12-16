import "server-only";
import { prisma } from "@/lib/db";
import { gapKey, isActive, journeyTravelMinutes } from "@/lib/conflicts";
import { placePair } from "@/lib/day-gap";
import { estimateTravel, type Point, type TravelEstimate } from "@/lib/travel-estimate";

interface Stop {
  id: string;
  start: Date;
  status: Parameters<typeof isActive>[0]["status"];
  venueId: string | null;
  venue: { latitude: number | null; longitude: number | null } | null;
}

const point = (v: Stop["venue"]): Point | null => (v && v.latitude !== null && v.longitude !== null ? { latitude: v.latitude, longitude: v.longitude } : null);

/**
 * Travel between consecutive programmes that have no journey yet. What the PA typed for the two places
 * (venue_routes) wins; then earlier trips between the same two
 * venues (either direction) come first; otherwise venue coordinates. Returns {} when nothing is known.
 */
export async function estimateGaps(stops: Stop[], plannedPairs: Set<string>): Promise<Record<string, TravelEstimate>> {
  const active = stops.filter(isActive).sort((a, b) => a.start.getTime() - b.start.getTime());
  const pairs: { a: Stop; b: Stop }[] = [];
  for (let i = 0; i < active.length - 1; i++) {
    const a = active[i];
    const b = active[i + 1];
    if (!a.venueId || !b.venueId || a.venueId === b.venueId || plannedPairs.has(gapKey(a.id, b.id))) continue;
    pairs.push({ a, b });
  }
  if (pairs.length === 0) return {};

  const routes = await prisma.venueRoute.findMany({
    where: { OR: pairs.map(({ a, b }) => placePair(a.venueId!, b.venueId!)).map(([venueAId, venueBId]) => ({ venueAId, venueBId })) },
    select: { venueAId: true, venueBId: true, distanceKm: true, minutes: true },
  });
  const history = await prisma.journey.findMany({
    where: {
      status: { not: "CANCELLED" },
      OR: pairs.flatMap(({ a, b }) => [
        { fromProgramme: { venueId: a.venueId }, toProgramme: { venueId: b.venueId } },
        { fromProgramme: { venueId: b.venueId }, toProgramme: { venueId: a.venueId } },
      ]),
    },
    select: {
      plannedDeparture: true,
      plannedArrival: true,
      actualDeparture: true,
      actualArrival: true,
      fromProgramme: { select: { venueId: true } },
      toProgramme: { select: { venueId: true } },
      segments: { select: { departAt: true, arriveAt: true } },
    },
    orderBy: { plannedDeparture: "desc" },
    take: 200,
  });

  const out: Record<string, TravelEstimate> = {};
  for (const { a, b } of pairs) {
    const same = history.filter((j) => {
      const f = j.fromProgramme?.venueId;
      const t = j.toProgramme?.venueId;
      return (f === a.venueId && t === b.venueId) || (f === b.venueId && t === a.venueId);
    });
    const actualMinutes = same
      .filter((j) => j.actualDeparture && j.actualArrival)
      .slice(0, 5)
      .map((j) => Math.round((j.actualArrival!.getTime() - j.actualDeparture!.getTime()) / 60_000));
    const plannedMinutes = same.slice(0, 5).map((j) => journeyTravelMinutes(j));
    const [x, y] = placePair(a.venueId!, b.venueId!);
    const own = routes.find((r) => r.venueAId === x && r.venueBId === y) ?? null;
    const e = estimateTravel({ from: point(a.venue), to: point(b.venue), actualMinutes, plannedMinutes, own });
    if (e) out[gapKey(a.id, b.id)] = e;
  }
  return out;
}
