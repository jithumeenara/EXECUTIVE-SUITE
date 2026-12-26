import "server-only";
import { request as httpsRequest } from "node:https";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { BlockList, isIP } from "node:net";
import {
  SOURCE_CONFIDENCE,
  consentTarget,
  coordsFromMapsText,
  coordsFromPlainText,
  featureFromMapsText,
  inIndia,
  isFollowableHost,
  parseMapsLink,
  placeIdFromMapsText,
  placeNameFromMapsText,
  placeQueryFromMapsText,
  type Confidence,
  type CoordinateSource,
} from "@/lib/maps-link";
import { claimMapsCall, mapsKey } from "@/server/google-maps";
import { serverWhy, type ServerWhy } from "@/lib/map-problem";
import { regionFrom, type Region } from "@/lib/place-region";

const NO_REGION: Region = { country: null, state: null, district: null };

// Venue position from a pasted Google Maps link (or plain coordinates).
//  0. Plain coordinates ("8.7379, 76.7163" or degrees) are read as text (no request).
//  1. A full link is read as text (no request).
//  2. A short link (share.google, maps.app.goo.gl, goo.gl/maps) is followed hop by hop: only
//     redirects (301/302/303/307/308), only https to exact Google hosts, at most MAX_HOPS, no loops.
//     Every connection checks the address DNS gave: private, loopback, link-local and metadata
//     addresses are refused at connect time (so DNS rebinding cannot reach them).
//  3. Coordinates, best first: dropped pin (!3d!4d) → "lat,lng" query → Place ID (Places API) →
//     place or address search (Places API) → map centre (@lat,lng, approximate).
// The Places API (New) is used only when a key is set (System configuration → Google Maps Platform,
// or GOOGLE_MAPS_API_KEY); without one, links that only name a place explain what to do. Calls with
// the key are capped per office and day (src/server/google-maps.ts), counted in the database.
// The whole look-up has one deadline (LOOKUP_MS), however many hops it takes.

const MAX_HOPS = 5;
const TIMEOUT_MS = 5000;
const LOOKUP_MS = 12_000;
/** A place found by name must be this close to the map view the link showed, or it is not used. */
const NEAR_KM = 25;
const MAX_BODY = 64_000;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const API_HOST = { "Places API (New)": "places.googleapis.com", "Routes API": "routes.googleapis.com" } as const;
const API_HOSTS: string[] = Object.values(API_HOST);

/** Per person: at most this many look-ups a minute (each may wait on Google for a few seconds). */
const PER_MINUTE = 10;
const recent = new Map<string, number[]>();

/** True when this person may look up another link now (in memory; enough for one office server). */
export function allowLookup(userId: string, now = Date.now(), perMinute = PER_MINUTE): boolean {
  const list = (recent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= perMinute) {
    recent.set(userId, list);
    return false;
  }
  list.push(now);
  recent.set(userId, list);
  if (recent.size > 500) for (const [k, v] of recent) if (v.every((t) => now - t >= 60_000)) recent.delete(k);
  return true;
}

export type MapsErrorCode = "INVALID_URL" | "UNSUPPORTED_DOMAIN" | "COORDINATES_NOT_FOUND" | "API_KEY_MISSING" | "API_ERROR" | "NETWORK_ERROR";

export type MapsLinkResult =
  | {
      ok: true;
      latitude: number;
      longitude: number;
      source: CoordinateSource;
      confidence: Confidence;
      resolvedUrl: string;
      placeId: string | null;
      name: string | null;
      address: string | null;
      /** Country, state and district from Google's address parts (nulls without a place look-up). */
      region: Region;
      outsideIndia: boolean;
    }
  | { ok: false; code: MapsErrorCode; error: string; resolvedUrl: string | null; place: string | null };

// ── Guarded HTTPS client ────────────────────────────────────

export interface HttpReply {
  status: number;
  location: string | null;
  body: string | null;
}
export interface HttpClient {
  (req: { method: "GET" | "POST"; url: URL; headers?: Record<string, string>; body?: string; readBody: boolean; timeoutMs?: number }): Promise<HttpReply>;
}

// Separate lists: Node's BlockList matches every IPv4 address against an IPv6 "::ffff:0:0/96" rule,
// so IPv4 and IPv6 rules must not share one list.
const blocked4 = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) blocked4.addSubnet(net, bits, "ipv4");
const global6 = new BlockList();
global6.addSubnet("2000::", 3, "ipv6");
const blocked6 = new BlockList();
// Teredo, documentation and 6to4 can wrap an IPv4 address (possibly a private one): refused.
for (const [net, bits] of [["2001::", 32], ["2001:db8::", 32], ["2002::", 16]] as const) blocked6.addSubnet(net, bits, "ipv6");

/**
 * True for an address the server must never connect to for a user-supplied link. IPv6 must be
 * global unicast (2000::/3, which leaves out loopback, unique-local, link-local, multicast,
 * IPv4-mapped/compatible and NAT64 forms), and not a tunnel or documentation range.
 */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return blocked4.check(address, "ipv4");
  if (family === 6) return !global6.check(address, "ipv6") || blocked6.check(address, "ipv6");
  return true;
}

/** DNS lookup that refuses private and internal addresses (used by the socket itself, so no rebinding window). */
export function guardedLookup(hostname: string, options: object, callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) {
  const wantAll = Boolean((options as { all?: boolean }).all);
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, wantAll ? [] : "", 0);
    const list = addresses as LookupAddress[];
    if (list.length === 0 || list.some((a) => isBlockedAddress(a.address))) {
      const e: NodeJS.ErrnoException = new Error("Refused: the address is not a public Internet address.");
      e.code = "EBLOCKED";
      return callback(e, wantAll ? [] : "", 0);
    }
    if (wantAll) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}

/** One https request: no redirects followed, certificate checked, time and size limited. */
export const guardedHttp: HttpClient = ({ method, url, headers, body, readBody, timeoutMs }) =>
  new Promise((resolve, reject) => {
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:") return reject(new Error("https only"));
    // Names only (Node skips the lookup check for an IP address), and only Google's.
    if (isIP(host.replace(/^\[|\]$/g, "")) || url.port || url.username || url.password) return reject(new Error("refused address"));
    if (!isFollowableHost(host) && !API_HOSTS.includes(host)) return reject(new Error("refused host"));
    const budget = Math.max(1, Math.min(timeoutMs ?? TIMEOUT_MS * 2, TIMEOUT_MS * 2));
    const req = httpsRequest(
      url,
      { method, headers: { "user-agent": "Mozilla/5.0 (compatible; venue-link-check)", accept: "text/html,application/json", ...headers }, lookup: guardedLookup as never, timeout: Math.min(TIMEOUT_MS, budget) },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === "string" ? res.headers.location : null;
        if (!readBody) {
          res.resume();
          return resolve({ status, location, body: null });
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BODY) {
            res.destroy();
            return;
          }
          chunks.push(c);
        });
        res.on("close", () => resolve({ status, location, body: Buffer.concat(chunks).toString("utf8").slice(0, MAX_BODY) }));
        res.on("error", reject);
      },
    );
    const overall = setTimeout(() => req.destroy(new Error("timeout")), budget);
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", (e) => {
      clearTimeout(overall);
      reject(e);
    });
    req.on("close", () => clearTimeout(overall));
    if (body) req.write(body);
    req.end();
  });

// ── Resolver ────────────────────────────────────────────────

const NEEDS_PIN = "In Google Maps, press and hold the spot to drop a pin, then Share and paste that link, or paste the numbers it shows.";

/** Always https (a plain http link is upgraded, so nobody on the way can change the answer). */
function https(url: URL): URL {
  if (url.protocol === "https:") return url;
  const u = new URL(url.href);
  u.protocol = "https:";
  return u;
}

export interface ResolveOptions {
  http?: HttpClient;
  /** Places API key; `null` = none. Omitted: from System configuration or GOOGLE_MAPS_API_KEY. */
  apiKey?: string | null;
  /** Takes one call from the daily allowance (tests pass their own). */
  claim?: typeof claimMapsCall;
  now?: () => number;
}

const fail = (code: MapsErrorCode, error: string, resolvedUrl: string | null = null, place: string | null = null): MapsLinkResult => ({ ok: false, code, error, resolvedUrl, place });

export async function coordinatesFromMapsLink(text: string, opts: ResolveOptions = {}): Promise<MapsLinkResult> {
  const http = opts.http ?? guardedHttp;
  const now = opts.now ?? Date.now;
  const deadline = now() + LOOKUP_MS;
  const timeLeft = () => deadline - now();
  const TOO_SLOW = "Google took too long to answer. Try again, or paste the numbers instead.";

  // 0. Numbers pasted instead of a link.
  const typed = coordsFromPlainText(text);
  if (typed) {
    return { ok: true, latitude: typed.lat, longitude: typed.lng, source: "coordinates", confidence: SOURCE_CONFIDENCE.coordinates, resolvedUrl: "", placeId: null, name: null, address: null, region: NO_REGION, outsideIndia: !inIndia(typed) };
  }

  const parsed = parseMapsLink(text);
  if (!parsed) {
    const looksLikeUrl = /^\s*(https?:\/\/)?[\w.-]+\.[a-z]{2,}(\/|\s*$)/i.test(text);
    return fail(
      looksLikeUrl ? "UNSUPPORTED_DOMAIN" : "INVALID_URL",
      "Paste a Google Maps link (google.com/maps…, share.google/…, maps.app.goo.gl/… or goo.gl/maps/…), or the coordinates, e.g. 8.7379, 76.7163.",
    );
  }

  // Follow a short link to where it leads.
  let current = https(parsed.url);
  if (parsed.short) {
    const seen = new Set<string>();
    for (let hop = 0; ; hop++) {
      if (seen.has(current.href)) return fail("COORDINATES_NOT_FOUND", "This link goes round in circles.");
      if (hop >= MAX_HOPS) return fail("COORDINATES_NOT_FOUND", "This link redirects too many times.");
      if (timeLeft() <= 0) return fail("NETWORK_ERROR", TOO_SLOW);
      seen.add(current.href);
      const short = current.hostname === "share.google" || current.hostname === "maps.app.goo.gl" || current.hostname === "goo.gl";
      let reply: HttpReply;
      try {
        // Only a short-link service's own reply is ever read (some answer with a page holding the full link).
        reply = await http({ method: "GET", url: current, readBody: short, timeoutMs: timeLeft() });
      } catch {
        return fail("NETWORK_ERROR", "Could not open the link just now. Check the internet connection and try again, or paste the numbers instead.");
      }
      if (REDIRECTS.has(reply.status) && reply.location) {
        let next: URL;
        try {
          next = new URL(reply.location, current);
        } catch {
          break;
        }
        // A Google consent page carries the maps link in its "continue" part: read, never opened.
        const behindConsent = consentTarget(next);
        if (behindConsent) {
          current = behindConsent;
          break;
        }
        if ((next.protocol !== "https:" && next.protocol !== "http:") || next.port || next.username || next.password || !isFollowableHost(next.hostname)) {
          return fail("UNSUPPORTED_DOMAIN", "This short link does not lead to Google Maps.");
        }
        current = https(next);
        // Google asks this server to prove it is not a robot: nothing more can be read now.
        if (current.pathname.startsWith("/sorry")) return fail("NETWORK_ERROR", `Google is limiting look-ups from this server just now. Try later. ${NEEDS_PIN}`);
        // Stop as soon as the address itself says where it is. A Google search page ("map of
        // <address>", where share.google often ends) is never opened.
        if (coordsFromMapsText(current.href)?.approx === false || placeIdFromMapsText(current.href) || featureFromMapsText(current.href) || current.pathname === "/search") break;
        continue;
      }
      if (reply.status >= 200 && reply.status < 300 && short && reply.body) {
        const inPage = /https:\/\/(?:www\.)?google\.[a-z.]+\/maps\/[^"'\s<>]{1,1500}/.exec(reply.body);
        if (inPage) {
          try {
            const u = new URL(inPage[0].replace(/&amp;/g, "&"));
            if (isFollowableHost(u.hostname) && !u.port && !u.username) current = u;
          } catch {
            /* ignore */
          }
        }
      }
      break;
    }
  }

  const resolvedUrl = current.href;
  const name = placeNameFromMapsText(resolvedUrl);
  const place = placeQueryFromMapsText(resolvedUrl);
  const done = (lat: number, lng: number, source: CoordinateSource, extra: { placeId?: string | null; name?: string | null; address?: string | null; region?: Region } = {}): MapsLinkResult => ({
    ok: true,
    latitude: lat,
    longitude: lng,
    source,
    confidence: SOURCE_CONFIDENCE[source],
    resolvedUrl,
    placeId: extra.placeId ?? null,
    name: extra.name ?? name,
    address: extra.address ?? null,
    region: extra.region ?? NO_REGION,
    outsideIndia: !inIndia({ lat, lng }),
  });

  // 1–2. Pin or explicit point in the address.
  const found = coordsFromMapsText(resolvedUrl);
  if (found && !found.approx) return done(found.lat, found.lng, found.kind === "pin" ? "place_pin" : "query");
  const centre = found?.approx ? found : null;

  // 3–4. Place ID, then the place or address it names: Places API (New), only with a key.
  // A link shared from a phone has no Place ID but Google's number of the place, which gives it.
  const feature = featureFromMapsText(resolvedUrl);
  const placeId = placeIdFromMapsText(resolvedUrl) ?? feature?.placeId ?? null;
  if (placeId || place) {
    const key = opts.apiKey !== undefined ? opts.apiKey : await mapsKey();
    if (!key) {
      if (!centre) {
        return fail(
          "API_KEY_MISSING",
          `This link only names a place${place ? ` (“${place}”)` : ""}, with no map position. ${NEEDS_PIN} (An admin can add a Google Maps API key in System configuration to look these up.)`,
          resolvedUrl,
          place,
        );
      }
    } else {
      const claim = opts.claim ?? claimMapsCall;
      try {
        let hit: PlaceHit | null = null;
        let source: CoordinateSource = "place_id";
        if (placeId) {
          if (timeLeft() <= 0) return fail("NETWORK_ERROR", TOO_SLOW, resolvedUrl, place);
          const allowed = await claim("details");
          if (!allowed.ok) return fail("API_ERROR", dailyLimitMessage(allowed.limit), resolvedUrl, place);
          hit = await placeDetails(http, key, placeId, timeLeft());
        }
        if (!hit && place) {
          if (timeLeft() <= 0) return fail("NETWORK_ERROR", TOO_SLOW, resolvedUrl, place);
          const allowed = await claim("search");
          if (!allowed.ok) return fail("API_ERROR", dailyLimitMessage(allowed.limit), resolvedUrl, place);
          hit = await placeSearch(http, key, place, centre, timeLeft(), feature?.cid ?? null);
          // The same number as in the link: this very place, not only one with its name.
          source = feature && hit ? "place_id" : "place_search";
          // A same-named place far from the map the link showed is someone else's: not used.
          if (hit && centre && distanceKm(hit, centre) > NEAR_KM) hit = null;
        }
        if (hit) return done(hit.lat, hit.lng, source, { placeId: hit.id ?? placeIdFromMapsText(resolvedUrl), name: name ?? hit.name, address: hit.address, region: hit.region });
      } catch (err) {
        if (err instanceof GoogleError) return fail("API_ERROR", err.message, resolvedUrl, place);
        return fail("NETWORK_ERROR", "Google Places did not answer just now. Try again, or paste the numbers instead.", resolvedUrl, place);
      }
    }
  }

  // 5. Only the centre of the map view: approximate.
  if (centre) return done(centre.lat, centre.lng, "map_centre");
  return fail("COORDINATES_NOT_FOUND", `Unable to find a position in this link. ${NEEDS_PIN}`, resolvedUrl, place);
}

function dailyLimitMessage(limit: number) {
  // The day's cap or the month's free amount: the app never goes on to paid use.
  return `The office's free Google look-ups (${limit} a day, and the month's free amount) are used up for now. ${NEEDS_PIN}`;
}

/** Great-circle distance in km. */
function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// ── Google Places API (New) and Routes API ──────────────────
// Place Details: GET https://places.googleapis.com/v1/places/{id}; Text Search: POST
// https://places.googleapis.com/v1/places:searchText. Place names and roads: src/server/maps-search.ts. The key goes in X-Goog-Api-Key and only the
// fields needed are asked for (X-Goog-FieldMask): Place Details asks only for Essentials fields.
// The key is never sent to the browser, logged or put in a message.

export class GoogleError extends Error {
  /** `key`: the key itself was refused, so somebody has to look at it. */
  constructor(
    message: string,
    readonly key = false,
    readonly why: ServerWhy = "net",
  ) {
    super(message);
  }
}

export interface PlaceHit {
  lat: number;
  lng: number;
  id: string | null;
  name: string | null;
  address: string | null;
  region: Region;
}

/** Text from Google, cleaned like any text that fills a form (no control or direction characters). */
export function cleanText(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, 200) : null;
}

function readPlace(p: unknown): PlaceHit | null {
  const o = p as { id?: unknown; location?: { latitude?: unknown; longitude?: unknown }; displayName?: { text?: unknown }; formattedAddress?: unknown; addressComponents?: unknown } | null;
  const lat = Number(o?.location?.latitude);
  const lng = Number(o?.location?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  const id = cleanText(o?.id);
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, id: id && /^[A-Za-z0-9_-]+$/.test(id) ? id : null, name: cleanText(o?.displayName?.text), address: cleanText(o?.formattedAddress), region: regionFrom(o?.addressComponents) };
}

export async function googleCall(
  http: HttpClient,
  key: string,
  { api, method, path, fields, timeoutMs, body }: { api: keyof typeof API_HOST; method: "GET" | "POST"; path: string; /** X-Goog-FieldMask: decides what Google charges for. */ fields: string; timeoutMs: number; body?: object },
): Promise<unknown> {
  const reply = await http({
    method,
    url: new URL(path, `https://${API_HOST[api]}`),
    headers: { "x-goog-api-key": key, "x-goog-fieldmask": fields, ...(body ? { "content-type": "application/json" } : {}), accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    readBody: true,
    timeoutMs,
  });
  // Google's error body says whether the key was the problem (API_KEY_INVALID, PERMISSION_DENIED …).
  const reason = reply.status >= 400 ? (reply.body ?? "").slice(0, 4000) : "";
  const keyProblem = reply.status === 403 || /API_KEY|api key|PERMISSION_DENIED|SERVICE_DISABLED|BILLING/i.test(reason);
  if (reply.status === 404) return null;
  if (keyProblem) throw new GoogleError(`Google refused the Maps API key. Check the key, its restrictions, billing, and that ${api} is enabled for it.`, true, serverWhy(reply.status, reason));
  if (reply.status === 400) return null; // a place ID or name Google could not use: try the next way
  if (reply.status === 429) throw new GoogleError("Google is busy or the key's quota is used up. Try again later.", false, "over");
  if (reply.status < 200 || reply.status >= 300) throw new GoogleError("Google could not answer just now. Try again later.");
  try {
    return JSON.parse(reply.body ?? "null");
  } catch {
    throw new GoogleError("Google sent an answer that could not be read.");
  }
}

/** Where a place is. `session`: the search it was chosen from, which Google then counts as one. */
export async function placeDetails(http: HttpClient, key: string, placeId: string, timeoutMs: number, session?: string): Promise<PlaceHit | null> {
  const path = `/v1/places/${encodeURIComponent(placeId)}${session ? `?sessionToken=${encodeURIComponent(session)}` : ""}`;
  // addressComponents is a Place Details Essentials field like the others (Google's "Place data fields" page, 17 Dec 2026).
  return readPlace(await googleCall(http, key, { api: "Places API (New)", method: "GET", path, fields: "id,location,formattedAddress,addressComponents", timeoutMs }));
}

async function placeSearch(http: HttpClient, key: string, query: string, near: { lat: number; lng: number } | null, timeoutMs: number, cid: string | null): Promise<PlaceHit | null> {
  const json = (await googleCall(http, key, {
    api: "Places API (New)",
    method: "POST",
    path: "/v1/places:searchText",
    // Text Search Pro already (location, displayName); addressComponents and googleMapsUri are in the same tier.
    fields: `places.id,places.location,places.displayName,places.formattedAddress,places.addressComponents${cid ? ",places.googleMapsUri" : ""}`,
    timeoutMs,
    body: {
      textQuery: query,
      regionCode: "IN",
      languageCode: "en",
      pageSize: cid ? 10 : 1,
      // Prefer results around the map the link showed (a bias, not a hard limit; checked after).
      ...(near ? { locationBias: { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: NEAR_KM * 1000 } } } : {}),
    },
  })) as { places?: unknown[] } | null;
  if (!cid) return readPlace(json?.places?.[0] ?? null);
  // The link says which place it is: one that only has the same name is never used.
  return readPlace(json?.places?.find((p) => cidOf((p as { googleMapsUri?: unknown } | null)?.googleMapsUri) === cid) ?? null);
}

/** The number in Google's own link to a place: https://maps.google.com/?cid=123… */
function cidOf(uri: unknown): string | null {
  return typeof uri === "string" ? (/[?&]cid=(\d{1,20})(?!\d)/.exec(uri)?.[1] ?? null) : null;
}
