// Google Maps Platform: what the app may use in a day, and the addresses of maps shown on a page.
// Pure (no network). Prices and free amounts were read on 17 Dec 2026 from
// https://developers.google.com/maps/billing-and-pricing/pricing (the world list; India's is higher).

/** What the app asks Google for. Each is counted on its own, as Google does. */
export type MapsCall = "route" | "suggest" | "details" | "search" | "map";
export const MAPS_CALLS: MapsCall[] = ["route", "suggest", "details", "search", "map"];

/** Calls a month that cost nothing: Routes Essentials, Autocomplete, Place Details Essentials, Text Search Pro, Dynamic Maps (one opening of the map page). */
export const FREE_A_MONTH: Record<MapsCall, number> = { route: 10_000, suggest: 10_000, details: 10_000, search: 5_000, map: 10_000 };

/**
 * The app stops here each day (IST), whatever the settings say. Even a month in which every day is
 * used up stays below the free amount (32 days: Google's month and the IST day do not start together).
 */
export const FREE_A_DAY: Record<MapsCall, number> = { route: 300, suggest: 300, details: 300, search: 150, map: 300 };

/**
 * The month's hard stop (owner, 24 Dec 2026: "when the free use is over, block; never go to
 * payment"): 90% of the free amount, so Google's month (Pacific time) starting a few hours after
 * the IST one, or a call counted late, still stays free. Nothing is asked past it until next month.
 */
export const monthLimit = (call: MapsCall) => Math.floor(FREE_A_MONTH[call] * 0.9);

/** The office can set a lower number, never a higher one. Empty or wrong: the free amount. */
export function dayLimit(call: MapsCall, setting: string | null): number {
  const n = setting === null || !/^\d{1,4}$/.test(setting.trim()) ? Infinity : Number(setting);
  return Math.min(n, FREE_A_DAY[call]);
}

/** The shape of a Google place ID. */
export const PLACE_ID = /^[A-Za-z0-9_-]{10,300}$/;

export interface MapPoint {
  latitude: number | null;
  longitude: number | null;
  name?: string | null;
  address?: string | null;
  district?: string | null;
}

const spot = (p: MapPoint) => (p.latitude !== null && p.longitude !== null ? `${p.latitude},${p.longitude}` : [p.name, p.address, p.district].filter(Boolean).join(", ")).slice(0, 300);

const embed = (mode: string, key: string, q: Record<string, string>) => `https://www.google.com/maps/embed/v1/${mode}?${new URLSearchParams({ key, ...q, region: "IN" })}`;

/** A map with one place on it (Maps Embed API: no charge). Null when there is no key or no place. */
export function placeMapUrl(key: string | null, p: MapPoint | null): string | null {
  return key && p && spot(p) ? embed("place", key, { q: spot(p) }) : null;
}

/** A map with the road between two places. */
export function roadMapUrl(key: string | null, from: string, to: string): string | null {
  return key && from.trim() && to.trim() ? embed("directions", key, { origin: from.slice(0, 300), destination: to.slice(0, 300), mode: "driving" }) : null;
}

/** "5025s" → 85 minutes, up to the next five: an answer without traffic is never made to look exact. */
export function routeMinutes(duration: unknown): number | null {
  const m = typeof duration === "string" ? /^(\d{1,7})(?:\.\d+)?s$/.exec(duration) : null;
  return m ? Math.max(5, Math.ceil(Number(m[1]) / 300) * 5) : null;
}
