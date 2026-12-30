// How far it still is, from a place sent on the way (owner, 27 Dec 2026; UPDATE10). Pure. No Google call: the
// road that is known, in the share of the straight line still to go. Always "about".
import { haversineKm, minutesForKm, roadKmBetween, type Point } from "./travel-estimate";

/** An older place says nothing about how far it is now. */
export const HERE_FRESH_MIN = 15;
/** A place less exact than this (in metres) is not taken. */
export const HERE_EXACT_M = 1000;

export interface Left {
  km: number;
  minutes: number;
}
export interface Road {
  from: Point | null;
  to: Point;
  km: number | null;
  minutes: number | null;
}

export function kmLeft(here: Point, r: Road): Left {
  const toGo = haversineKm(here, r.to);
  const whole = r.from ? haversineKm(r.from, r.to) : 0;
  // A short way: the share of the straight line says nothing there.
  if (whole >= 1 && r.km !== null && r.minutes !== null) {
    const part = Math.min(1, toGo / whole);
    return { km: Math.round(r.km * part), minutes: Math.max(1, Math.round(r.minutes * part)) };
  }
  const km = roadKmBetween(here, r.to);
  return { km: Math.round(km), minutes: km < 1 ? 1 : minutesForKm(km) };
}

/** Far off the way: the position of an office, or a wrong one. Without a start nobody can say. */
export const offTheWay = (here: Point, r: Pick<Road, "from" | "to">): boolean => !!r.from && haversineKm(r.from, here) + haversineKm(here, r.to) > haversineKm(r.from, r.to) * 1.5 + 10;

export const isFresh = (seenAt: Date, now: Date) => now.getTime() - seenAt.getTime() <= HERE_FRESH_MIN * 60_000;
