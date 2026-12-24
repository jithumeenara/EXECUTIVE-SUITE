// Road distance from Google Routes API (Compute Routes, Essentials: no traffic), kept once per pair
// of map points in road_routes. Pure: the keys, when to ask again, and reading Google's answer.
// The office's own km/minutes always win; without an answer the straight-line estimate stays.

import { routeMinutes } from "@/lib/google-maps";
import type { Point } from "@/lib/travel-estimate";

/** A point as stored: "lat,lng" with 5 decimals (about a metre), so a moved place is a new pair. */
export const pointKey = (p: Point) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`;

/** The same row for both directions: the smaller text first. */
export function routePair(from: Point, to: Point): { a: string; b: string } | null {
  const x = pointKey(from);
  const y = pointKey(to);
  if (x === y) return null;
  return x < y ? { a: x, b: y } : { a: y, b: x };
}
export const pairKey = (p: { a: string; b: string }) => `${p.a}|${p.b}`;

/** Asked again after this long: roads change slowly. */
export const ROUTE_KEEP_DAYS = 180;
/** No road found (or Google failed to answer one): tried again after this long. */
export const ROUTE_RETRY_DAYS = 1;
/** At most this many pairs are asked for in one go (a day has few gaps). */
export const ROUTES_AT_ONCE = 8;

export interface StoredRoute {
  km: number | null;
  minutes: number | null;
  fetchedAt: Date;
}

/** True when Google should be asked (again) for this pair. */
export function needsAsking(row: StoredRoute | null | undefined, now: Date): boolean {
  if (!row) return true;
  const age = now.getTime() - row.fetchedAt.getTime();
  const day = 86_400_000;
  return row.minutes === null ? age > ROUTE_RETRY_DAYS * day : age > ROUTE_KEEP_DAYS * day;
}

/** The answer Google gave as km (one decimal) and minutes, or null when there is no usable road. */
export function readRoute(json: unknown): { km: number; minutes: number } | null {
  const r = (json as { routes?: { distanceMeters?: unknown; duration?: unknown }[] } | null)?.routes?.[0];
  const meters = Number(r?.distanceMeters);
  const minutes = routeMinutes(r?.duration);
  if (!Number.isFinite(meters) || meters <= 0 || minutes === null) return null;
  const km = Math.round(meters / 100) / 10;
  if (km > 5000 || minutes > 2880) return null;
  return { km, minutes };
}

/** The request body: driving, no traffic (the Essentials price), Indian roads. */
export function routeRequest(from: Point, to: Point) {
  const at = (p: Point) => ({ location: { latLng: { latitude: p.latitude, longitude: p.longitude } } });
  return { origin: at(from), destination: at(to), travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE", regionCode: "IN", units: "METRIC" };
}
