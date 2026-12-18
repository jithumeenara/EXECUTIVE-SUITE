import "server-only";
import { PLACE_ID, routeMinutes } from "@/lib/google-maps";
import type { Point } from "@/lib/travel-estimate";
import { claimMapsCall, mapsKey } from "@/server/google-maps";
import { GoogleError, cleanText, googleCall, guardedHttp, placeDetails, type HttpClient } from "@/server/maps-link";

// Places by name and the road between two places, from Google, only when somebody asks for it with a
// tap. Every call is taken from the day's allowance first (google-maps.ts). Nothing is kept here: what
// the person then saves is the office's own place or the office's own km and time.

const TIMEOUT_MS = 8000;

export type Refusal = "no-key" | "used-up" | "key" | "busy" | "none";
export interface FoundPlace {
  id: string;
  name: string;
  detail: string;
}

interface Deps {
  http?: HttpClient;
  key?: string | null;
  claim?: typeof claimMapsCall;
}

async function ask<T>(deps: Deps, call: Parameters<typeof claimMapsCall>[0], fn: (http: HttpClient, key: string) => Promise<T | null>): Promise<{ ok: true; value: T } | { ok: false; why: Refusal }> {
  const key = deps.key !== undefined ? deps.key : await mapsKey();
  if (!key) return { ok: false, why: "no-key" };
  if (!(await (deps.claim ?? claimMapsCall)(call)).ok) return { ok: false, why: "used-up" };
  try {
    const value = await fn(deps.http ?? guardedHttp, key);
    return value === null ? { ok: false, why: "none" } : { ok: true, value };
  } catch (err) {
    return { ok: false, why: err instanceof GoogleError && err.key ? "key" : "busy" };
  }
}

/** Kerala: places here come first, others in India are still found. */
const KERALA = { rectangle: { low: { latitude: 8.2, longitude: 74.8 }, high: { latitude: 12.8, longitude: 77.5 } } };

/** Up to five places in India for what was typed. `session` ties them to the one then chosen. */
export const suggestPlaces = (text: string, session: string, deps: Deps = {}) =>
  ask(deps, "suggest", async (http, key) => {
    const prediction = "suggestions.placePrediction";
    const json = (await googleCall(http, key, {
      method: "POST",
      api: "Places API (New)",
      path: "/v1/places:autocomplete",
      fields: `${prediction}.placeId,${prediction}.structuredFormat.mainText.text,${prediction}.structuredFormat.secondaryText.text`,
      timeoutMs: TIMEOUT_MS,
      body: { input: text, sessionToken: session, includedRegionCodes: ["in"], languageCode: "en", locationBias: KERALA },
    })) as { suggestions?: { placePrediction?: { placeId?: unknown; structuredFormat?: { mainText?: { text?: unknown }; secondaryText?: { text?: unknown } } } }[] } | null;
    const found = (Array.isArray(json?.suggestions) ? json.suggestions : []).slice(0, 5).flatMap((s): FoundPlace[] => {
      const p = s?.placePrediction;
      const name = cleanText(p?.structuredFormat?.mainText?.text);
      return typeof p?.placeId === "string" && PLACE_ID.test(p.placeId) && name ? [{ id: p.placeId, name, detail: cleanText(p.structuredFormat?.secondaryText?.text) ?? "" }] : [];
    });
    return found.length > 0 ? found : null;
  });

/** Where a chosen place is, and its address. */
export const placeById = (id: string, session: string, deps: Deps = {}) => ask(deps, "details", (http, key) => placeDetails(http, key, id, TIMEOUT_MS, session));

/** Km and minutes by road, without live traffic (Compute Routes Essentials). */
export const roadBetween = (from: Point, to: Point, deps: Deps = {}) =>
  ask(deps, "route", async (http, key) => {
    const at = (p: Point) => ({ location: { latLng: { latitude: p.latitude, longitude: p.longitude } } });
    const json = (await googleCall(http, key, {
      method: "POST",
      api: "Routes API",
      path: "/directions/v2:computeRoutes",
      fields: "routes.distanceMeters,routes.duration",
      timeoutMs: TIMEOUT_MS,
      body: { origin: at(from), destination: at(to), travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE" },
    })) as { routes?: { distanceMeters?: unknown; duration?: unknown }[] } | null;
    const r = json?.routes?.[0];
    const metres = Number(r?.distanceMeters);
    const minutes = routeMinutes(r?.duration);
    return minutes !== null && Number.isFinite(metres) && metres > 0 ? { km: Math.max(0.1, Math.round(metres / 100) / 10), minutes } : null;
  });
