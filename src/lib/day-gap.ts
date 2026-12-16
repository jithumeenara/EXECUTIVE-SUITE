import { haversineKm, type Point } from "./travel-estimate";

// What a PA types about the time between two programmes (pure, shared by the browser and the server):
// the road (km and/or time, remembered for the two places) and a tea break.

/** Tea breaks to choose from, in minutes. */
export const BREAK_LENGTHS = [10, 15, 20, 30, 45, 60] as const;
export const MAX_KM = 5000;
export const MAX_MINUTES = 2880;
/** Faster than this is a typing mistake (5 minutes for 100 km would show a false green). */
export const MAX_KMH = 130;

export interface Route {
  distanceKm: number | null;
  minutes: number | null;
}

/** The typed road. Everything empty is `null`: the app's own estimate is used again. */
export function readRoute(km: string, hours: string, minutes: string): { route: Route | null } | { wrong: "km" | "time" | "speed" } {
  const kmText = km.trim().replace(",", ".");
  const [h, m] = [hours.trim(), minutes.trim()];
  if (!kmText && !h && !m) return { route: null };
  if (kmText && !/^\d{1,4}(\.\d{1,2})?$/.test(kmText)) return { wrong: "km" };
  const distanceKm = kmText ? Number(kmText) : null;
  if (distanceKm !== null && (distanceKm <= 0 || distanceKm > MAX_KM)) return { wrong: "km" };
  if ((h && !/^\d{1,2}$/.test(h)) || (m && !/^\d{1,4}$/.test(m))) return { wrong: "time" };
  const total = h || m ? Number(h || 0) * 60 + Number(m || 0) : null;
  if (total !== null && (total < 1 || total > MAX_MINUTES)) return { wrong: "time" };
  if (distanceKm !== null && total !== null && distanceKm / (total / 60) > MAX_KMH) return { wrong: "speed" };
  return { route: { distanceKm, minutes: total } };
}

/** The least the road can be: the straight line on the map, less a little for a rough pin. */
export const leastKm = (a: Point, b: Point) => Math.max(0, haversineKm(a, b) * 0.9 - 2);

/** True when the map shows that the typed km or time cannot be right (1 minute instead of 1 hour). */
export function shorterThanMap(route: Route, a: Point | null, b: Point | null): boolean {
  if (!a || !b) return false;
  const least = leastKm(a, b);
  return (route.distanceKm !== null && route.distanceKm < least) || (route.minutes !== null && least / (route.minutes / 60) > MAX_KMH);
}

/** A tea break from the list; 0 is none, null is not on the list. */
export function readBreak(value: string): number | null {
  const n = Number(value.trim() || 0);
  return n === 0 || (BREAK_LENGTHS as readonly number[]).includes(n) ? n : null;
}

/** What the popup showed, sent back with it, so that only what the person changed is written. */
export const routeKey = (r: Route | null) => `${r?.distanceKm ?? ""}|${r?.minutes ?? ""}`;
export const teaKey = (t: { minutes: number; place: string | null } | null) => `${t?.minutes ?? 0}|${t?.place ?? ""}`;

/** One row per pair of places, whichever way the trip goes: the smaller id first. */
export function placePair(a: string, b: string): [string, string] {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return x < y ? [x, y] : [y, x];
}
