// Travel-time estimates for gaps that have no travel plan yet. Pure functions (unit-tested).
//
// Free sources only, best first:
//   0. own:      km and/or minutes the PA typed for these two places (src/lib/day-gap.ts); always wins
//   0b. google:  road km and minutes from Google Routes API, kept per pair (src/server/road-routes.ts)
//   1. history:  actual times of earlier trips between the same two venues (median of recent ones)
//   2. plan:     travel times the PA entered for earlier journeys between the same venues
//   3. distance: straight-line distance × road factor ÷ average speed
//
// Free map routers (OpenStreetMap based) underestimate Indian roads badly (research notes,
// scheduling_routing_ai.md), so the distance rule is deliberately cautious and every estimate is
// labelled as one. The PA's own travel plan always replaces it. Official times are never changed.

/** Kerala roads wind; straight-line distance is multiplied by this. Assumption: calibrate with real trips. */
export const ROAD_FACTOR = 1.4;
/** Average door-to-door speed including towns and traffic (km/h). Assumption: calibrate with real trips. */
export const AVERAGE_SPEED_KMH = 40;
/** Getting into the car, parking, walking in: never less than this between two different venues. */
export const MIN_TRAVEL_MINUTES = 10;

export type EstimateSource = "own" | "google" | "history" | "plan" | "distance";

export interface TravelEstimate {
  minutes: number;
  source: EstimateSource;
  /** Short explanation for people, e.g. "median of 3 earlier trips" or "about 54 km by road". */
  detail: string;
  roadKm: number | null;
  /** Exactly what was typed, when source is "own". */
  own?: { distanceKm: number | null; minutes: number | null };
}

/** Minutes for a road whose length is known but not its time. */
export const minutesForKm = (km: number) => Math.max(MIN_TRAVEL_MINUTES, roundUp5((km / AVERAGE_SPEED_KMH) * 60));

export interface Point {
  latitude: number;
  longitude: number;
}

/** Great-circle distance in km. */
export function haversineKm(a: Point, b: Point): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rough road distance in km between two points. */
export function roadKmBetween(a: Point, b: Point): number {
  return haversineKm(a, b) * ROAD_FACTOR;
}

const roundUp5 = (m: number) => Math.ceil(m / 5) * 5;

function median(values: number[]): number {
  const s = [...values].sort((x, y) => x - y);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export function estimateTravel(input: {
  from: Point | null;
  to: Point | null;
  /** Minutes of earlier trips between these venues that were actually made (departed → arrived). */
  actualMinutes?: number[];
  /** Minutes of earlier planned journeys between these venues. */
  plannedMinutes?: number[];
  /** What the PA typed for these two places. */
  own?: { distanceKm: number | null; minutes: number | null } | null;
  /** What Google Routes API said for these two points (no traffic). */
  road?: { km: number; minutes: number } | null;
}): TravelEstimate | null {
  const own = input.own;
  if (own && (own.minutes !== null || own.distanceKm !== null)) {
    return { minutes: own.minutes ?? minutesForKm(own.distanceKm!), source: "own", detail: own.distanceKm === null ? "entered by the office" : `${own.distanceKm} km, entered by the office`, roadKm: own.distanceKm, own: { distanceKm: own.distanceKm, minutes: own.minutes } };
  }
  if (input.road) {
    return { minutes: Math.max(MIN_TRAVEL_MINUTES, input.road.minutes), source: "google", detail: `${input.road.km} km by road (Google)`, roadKm: Math.round(input.road.km) };
  }
  const roadKm = input.from && input.to ? Math.round(roadKmBetween(input.from, input.to)) : null;
  const actual = (input.actualMinutes ?? []).filter((m) => m > 0 && m < 24 * 60);
  if (actual.length > 0) {
    return { minutes: Math.max(MIN_TRAVEL_MINUTES, roundUp5(median(actual))), source: "history", detail: actual.length === 1 ? "from the last trip on this route" : `median of ${actual.length} earlier trips`, roadKm };
  }
  const planned = (input.plannedMinutes ?? []).filter((m) => m > 0 && m < 24 * 60);
  if (planned.length > 0) {
    return { minutes: Math.max(MIN_TRAVEL_MINUTES, roundUp5(median(planned))), source: "plan", detail: planned.length === 1 ? "from an earlier travel plan" : `from ${planned.length} earlier travel plans`, roadKm };
  }
  if (roadKm === null) return null;
  return { minutes: minutesForKm(roadKm), source: "distance", detail: `about ${roadKm} km by road at ${AVERAGE_SPEED_KMH} km/h`, roadKm };
}

/** Average speed of a finished trip, or null when it cannot be worked out sensibly. */
export function averageSpeedKmh(distanceKm: number | null | undefined, departed: Date | null | undefined, arrived: Date | null | undefined): number | null {
  if (!distanceKm || !departed || !arrived || distanceKm <= 0) return null;
  const hours = (arrived.getTime() - departed.getTime()) / 3_600_000;
  if (hours < 2 / 60) return null; // under two minutes: taps too close together to mean anything
  return Math.round((distanceKm / hours) * 10) / 10;
}
