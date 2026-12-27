import "server-only";
import { AT_STATION, legFrom, legTo, outOf, byRailOrAir, atStation, type LegEnds, type StationTimes } from "@/lib/journey-rules";
import { pairKey, routePair } from "@/lib/road-route";
import { estimateTravel, type Point } from "@/lib/travel-estimate";
import type { RoadAnswers } from "@/server/road-routes";
import { prisma } from "@/lib/db";

// The road to a station or airport and from the other one, added to a flight or train wherever its times
// are compared with a programme's: the clash check, running late, when to leave and "arrived?".

/** Minutes at the station or airport before it leaves (Settings). */
export async function stationTimes(db: Pick<typeof prisma, "systemSetting"> = prisma): Promise<StationTimes> {
  const rows = await db.systemSetting.findMany({ where: { key: { in: ["alerts.flightMinutes", "alerts.trainMinutes"] }, secret: false }, select: { key: true, value: true } });
  const [flight, train] = ["alerts.flightMinutes", "alerts.trainMinutes"].map((k) => rows.find((r) => r.key === k)?.value ?? null);
  const n = (v: string | null, usual: number) => (v && /^\d{1,3}$/.test(v) && Number(v) >= 5 && Number(v) <= 300 ? Number(v) : usual);
  return { flight: n(flight, AT_STATION.flight), train: n(train, AT_STATION.train) };
}

export const LEG_ENDS = { mode: true, fromText: true, toText: true, departsAt: true, arrivesAt: true, fromPlace: { select: { latitude: true, longitude: true } }, toPlace: { select: { latitude: true, longitude: true } } } as const;
export interface TimedLeg extends LegEnds {
  departsAt: Date;
  arrivesAt: Date;
}

/** The roads of these legs that are worth knowing: from where they are to the station, and on to the programme. */
export function legPairs(legs: readonly TimedLeg[], from: Point | null, to: Point | null): { from: Point; to: Point }[] {
  return legs.filter((l) => byRailOrAir(l.mode)).flatMap((l) => {
    const a = legFrom(l);
    const b = legTo(l);
    return [...(from && a ? [{ from, to: a }] : []), ...(b && to ? [{ from: b, to }] : [])];
  });
}

const road = (from: Point | null, to: Point | null, roads: RoadAnswers) => {
  if (!from || !to) return 0;
  const pair = routePair(from, to);
  return estimateTravel({ from, to, own: null, road: pair ? roads.get(pairKey(pair)) : null })?.minutes ?? 0;
};

/** The legs with the minutes before and after each: at the station, and the road as far as it is known. Only the first and the last one matter to whoever adds them up. */
export function withRoads<L extends TimedLeg>(legs: readonly L[], from: Point | null, to: Point | null, times: StationTimes, roads: RoadAnswers): (L & { before: number; after: number })[] {
  const first = legs.reduce<L | null>((m, l) => (!m || l.departsAt < m.departsAt ? l : m), null);
  const last = legs.reduce<L | null>((m, l) => (!m || l.arrivesAt > m.arrivesAt ? l : m), null);
  return legs.map((l) => ({
    ...l,
    before: l === first && byRailOrAir(l.mode) ? atStation(l.mode, times) + road(from, legFrom(l), roads) : 0,
    after: l === last && byRailOrAir(l.mode) ? outOf(l.mode) + road(legTo(l), to, roads) : 0,
  }));
}
