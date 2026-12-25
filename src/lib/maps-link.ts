// Coordinates from a Google Maps link pasted into the venue form. A full link carries the position in
// its text; a short share link (share.google, maps.app.goo.gl, goo.gl/maps) is followed to the full
// link by the server (src/server/maps-link.ts), only ever to Google hosts. A link that names a place
// without a position (share.google often leads to a Google search "map of <address>") needs the
// optional Google Places API key.

export interface LatLng {
  lat: number;
  lng: number;
}

/**
 * A position read from a link. `kind`: a dropped pin or place pin (`!3d…!4d…`), an explicit point
 * (`q=lat,lng`, `/search/lat,lng`), or only the centre of the map view. `approx` = centre.
 */
export interface FoundPosition extends LatLng {
  approx: boolean;
  kind: "pin" | "query" | "centre";
}

/** Hosts whose links may be read or followed. Exact names only (no suffix matching). */
const MAPS_HOSTS = new Set([
  "google.com",
  "www.google.com",
  "maps.google.com",
  "google.co.in",
  "www.google.co.in",
  "maps.google.co.in",
]);
const SHORT_HOSTS = new Set(["maps.app.goo.gl", "goo.gl", "share.google"]);

/** The link as a URL, if it is an https (or http) link to Google Maps or a Google short link. */
export function parseMapsLink(text: string): { url: URL; short: boolean } | null {
  const whole = text.trim();
  if (!whole || whole.length > 2000) return null;
  // A phone shares the place's name and the link in one text: the link is taken out of it.
  const trimmed = /https?:\/\/[^\s<>"]+/i.exec(whole)?.[0] ?? whole;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (SHORT_HOSTS.has(host)) {
    // goo.gl itself is only accepted for its maps links.
    if (host === "goo.gl" && !url.pathname.startsWith("/maps/")) return null;
    return { url, short: true };
  }
  if (!MAPS_HOSTS.has(host)) return null;
  // Only a map's own addresses: "/url?q=…" on the same host leads to any website.
  if (host.startsWith("maps.") ? /^\/($|maps(\/|$)|place\/)/.test(url.pathname) : /^\/maps(\/|$)/.test(url.pathname)) return { url, short: false };
  return null;
}

/** The pasted link as it is kept and opened: https, Google's own hosts only. Null when it is none. */
export function keptLink(text: string): string | null {
  const url = parseMapsLink(text)?.url;
  if (!url) return null;
  url.protocol = "https:";
  return url.href.length <= 2000 ? url.href : null;
}

/** What a tap on a place opens: the pasted link, else the way to its position, else a search for its name. */
export function placeHref(p: { place: string | null; link: string | null; latitude: number | null; longitude: number | null }): string | null {
  if (p.link) return p.link;
  if (p.latitude !== null && p.longitude !== null) return `https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`;
  return p.place ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.place)}` : null;
}

/** What stands in the link field of a place that is there already: its link, else its position. */
export const linkValue = (p: { link: string | null; latitude: number | null; longitude: number | null } | null): string =>
  !p ? "" : (p.link ?? (p.latitude !== null && p.longitude !== null ? `${p.latitude.toFixed(6)}, ${p.longitude.toFixed(6)}` : ""));

/** True for a host the server may follow a redirect to. */
export function isFollowableHost(host: string): boolean {
  const h = host.toLowerCase();
  return MAPS_HOSTS.has(h) || SHORT_HOSTS.has(h);
}

const NUM = String.raw`(-?\d{1,3}(?:\.\d+)?)`;

function valid(lat: number, lng: number, kind: FoundPosition["kind"]): FoundPosition | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, approx: kind === "centre", kind };
}

/**
 * The position in a Google Maps link, best first: the dropped pin (`!3d…!4d…`), a "lat,lng" query
 * (`q`, `query`, `destination`, `daddr`, or `/search/lat,lng`, `/place/lat,lng`), then the map
 * centre (`@lat,lng` or the legacy `ll=`, marked approx). A form with impossible numbers is skipped
 * and the next one tried. A directions link gives its destination, never its start.
 * Patterns are anchored and bounded (no nested repetition), so a long text cannot stall them.
 */
export function coordsFromMapsText(text: string): FoundPosition | null {
  let decoded = text;
  try {
    decoded = decodeURIComponent(text);
  } catch {
    /* keep the raw text */
  }
  // The place's own pin ("!8m2") first: a link may list other points before it.
  const pin = new RegExp(String.raw`!8m2!3d${NUM}!4d${NUM}`).exec(decoded) ?? new RegExp(String.raw`!3d${NUM}!4d${NUM}`).exec(decoded);
  const fromPin = pin && valid(Number(pin[1]), Number(pin[2]), "pin");
  if (fromPin) return fromPin;
  const pair = String.raw` {0,3}${NUM} {0,3}, {0,3}\+?${NUM}`;
  const query = new RegExp(String.raw`[?&](?:q|query|destination|daddr)=(?:loc:)?${pair}(?=[&#"\s(]|$)`).exec(decoded);
  const fromQuery = query && valid(Number(query[1]), Number(query[2]), "query");
  if (fromQuery) return fromQuery;
  const search = new RegExp(String.raw`/maps/(?:search|place)/${pair}(?=[/?,]|$)`).exec(decoded);
  const fromSearch = search && valid(Number(search[1]), Number(search[2]), "query");
  if (fromSearch) return fromSearch;
  // Degrees in the address (a dropped pin): /maps/place/8°44'16.4"N+76°42'58.7"E
  const degrees = /\/maps\/(?:search|place)\/([^/@?]{5,80})/.exec(decoded);
  const fromDegrees = degrees && coordsFromPlainText(degrees[1].replace(/\+/g, " "));
  if (fromDegrees) return fromDegrees;
  // A directions link: its "@" is only the view, often the start, so it is never used.
  if (/\/maps\/dir\//.test(decoded)) return destinationOf(decoded);
  const centre = new RegExp(String.raw`@${NUM},${NUM}(?=,|z|$)`).exec(decoded);
  const fromCentre = centre && valid(Number(centre[1]), Number(centre[2]), "centre");
  if (fromCentre) return fromCentre;
  const ll = new RegExp(String.raw`[?&]ll=${pair}(?=[&#"\s]|$)`).exec(decoded);
  return ll ? valid(Number(ll[1]), Number(ll[2]), "centre") : null;
}

/**
 * The last stop of a directions link (`!2m2!1d<lng>!2d<lat>` for each stop). Only when every stop in
 * the address has a position: with one missing, the last position could be the start.
 */
function destinationOf(decoded: string): FoundPosition | null {
  const path = /\/maps\/dir\/([^@?]*)/.exec(decoded)?.[1] ?? "";
  const stops = path.split("/").filter((p) => p && !p.startsWith("data=")).length;
  const points = [...decoded.matchAll(new RegExp(String.raw`!2m2!1d${NUM}!2d${NUM}`, "g"))];
  const last = points.at(-1);
  return last && points.length === stops ? valid(Number(last[2]), Number(last[1]), "query") : null;
}

const DMS = String.raw`(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:\.\d+)?)\s*(?:"|″|'')\s*([NSEW])`;

/**
 * Coordinates typed or copied as plain text (no request): "8.7379, 76.7163" as Google Maps shows
 * them after a long press, or degrees as on a computer: 8°44'16.4"N 76°42'58.7"E.
 */
export function coordsFromPlainText(text: string): FoundPosition | null {
  const t = text.trim();
  if (t.length > 80) return null;
  const dec = /^\(?\s*(-?\d{1,3}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?$/.exec(t);
  if (dec) return valid(Number(dec[1]), Number(dec[2]), "query");
  const dms = new RegExp(String.raw`^${DMS}[\s,]+${DMS}$`, "i").exec(t);
  if (!dms) return null;
  const part = (d: string, m: string, sec: string, hemi: string) => {
    if (Number(m) >= 60 || Number(sec) >= 60) return Number.NaN;
    const v = Number(d) + Number(m) / 60 + Number(sec) / 3600;
    return /[SW]/i.test(hemi) ? -v : v;
  };
  const a = { v: part(dms[1], dms[2], dms[3], dms[4]), h: dms[4].toUpperCase() };
  const b = { v: part(dms[5], dms[6], dms[7], dms[8]), h: dms[8].toUpperCase() };
  const lat = /[NS]/.test(a.h) ? a : b;
  const lng = lat === a ? b : a;
  if (!/[NS]/.test(lat.h) || !/[EW]/.test(lng.h)) return null;
  return valid(lat.v, lng.v, "query");
}

/** "School ground @ 8.73790, 76.71630": a typed name with the position the phone gave (HereButton). */
export function namedSpot(text: string): { name: string; spot: FoundPosition } | null {
  const m = /^(.+?)\s+@\s+(-?\d{1,3}\.\d+, -?\d{1,3}\.\d+)$/.exec(text.trim());
  if (!m || m[1].includes("://")) return null;
  const spot = coordsFromPlainText(m[2]);
  return spot ? { name: m[1], spot } : null;
}

/** What stands in the place field once the phone gave its position: a typed name stays, a link or older position goes. */
export function withPosition(typed: string, lat: number, lng: number): string {
  const at = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  const name = (namedSpot(typed)?.name ?? typed).trim().slice(0, 250);
  const keep = name && !name.includes("://") && parseMapsLink(name) === null && coordsFromPlainText(name) === null;
  return keep ? `${name} @ ${at}` : at;
}

const CONSENT_HOSTS = new Set(["consent.google.com", "consent.google.co.in"]);

/** The maps link a Google consent page carries in its "continue" part (read only, never opened). */
export function consentTarget(url: URL): URL | null {
  if (url.protocol !== "https:" || !CONSENT_HOSTS.has(url.hostname.toLowerCase())) return null;
  const next = url.searchParams.get("continue");
  if (!next) return null;
  try {
    const u = new URL(next);
    if (u.protocol !== "https:" || u.port || u.username || u.password || !MAPS_HOSTS.has(u.hostname.toLowerCase())) return null;
    return u;
  } catch {
    return null;
  }
}

/** The place name in a `/maps/place/<name>/` link, if any (used to fill an empty venue name). */
export function placeNameFromMapsText(text: string): string | null {
  const m = /\/maps\/place\/([^/@?]+)/.exec(text);
  if (!m) return null;
  let name: string;
  try {
    name = decodeURIComponent(m[1].replace(/\+/g, " "));
  } catch {
    return null;
  }
  // No control or direction-changing characters in a saved name.
  name = name.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\s+/g, " ").trim();
  if (!name || name.length > 160) return null;
  // Not a name: plain coordinates, degrees (8°44'16.4"N 76°42'58.7"E) or a Plus Code (QPM8+XH Varkala).
  if (/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(name) || /\d\s*°/.test(name) || /^[23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]{0,3}\b/i.test(name)) return null;
  return name;
}

/** Roughly India (with the islands), to catch a link to the wrong place. */
export function inIndia({ lat, lng }: LatLng): boolean {
  return lat >= 6 && lat <= 37.5 && lng >= 68 && lng <= 97.5;
}

/** Where a position came from, best first. `coordinates`: numbers pasted instead of a link. */
export type CoordinateSource = "coordinates" | "place_pin" | "query" | "place_id" | "place_search" | "map_centre";
export type Confidence = "high" | "medium" | "low";

export const SOURCE_CONFIDENCE: Record<CoordinateSource, Confidence> = {
  coordinates: "high",
  place_pin: "high",
  query: "high",
  place_id: "high",
  place_search: "medium",
  map_centre: "low",
};

/** A Google Place ID in a link (`query_place_id=`, `place_id=` or `place_id:`), if any. */
export function placeIdFromMapsText(text: string): string | null {
  let decoded = text;
  try {
    decoded = decodeURIComponent(text);
  } catch {
    /* keep the raw text */
  }
  const m = /(?:[?&](?:query_place_id|place_id)=|place_id:)([A-Za-z0-9_-]{16,300})(?![A-Za-z0-9_-])/.exec(decoded);
  return m ? m[1] : null;
}

/**
 * Google's own number of the place in a link (`ftid=0x…:0x…`, or `!1s0x…:0x…`), which links shared from
 * a phone carry instead of a position. `placeId`: the same two numbers in the form the Places API
 * takes; `cid`: the second one in decimal, as in the API's googleMapsUri. None in a directions link
 * (it has one for each stop) or when a link holds two different ones.
 */
export function featureFromMapsText(text: string): { placeId: string; cid: string } | null {
  let decoded = text;
  try {
    decoded = decodeURIComponent(text);
  } catch {
    /* keep the raw text */
  }
  if (/\/maps\/dir\//.test(decoded)) return null;
  const ids = new Set([...decoded.matchAll(/(?:[?&]ftid=|!1s)(0x[0-9a-f]{1,16}:0x[0-9a-f]{1,16})(?![0-9a-f])/gi)].map((m) => m[1].toLowerCase()));
  if (ids.size !== 1) return null;
  const [cell, cid] = [...ids][0].split(":").map((h) => BigInt(h));
  if (cell === BigInt(0) || cid === BigInt(0)) return null;
  const bytes = [0x0a, 0x12];
  for (const [tag, n] of [[0x09, cell], [0x11, cid]] as const) {
    bytes.push(tag);
    for (let i = 0; i < 8; i++) bytes.push(Number((n >> BigInt(8 * i)) & BigInt(255)));
  }
  const placeId = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return { placeId, cid: cid.toString() };
}

/**
 * The place or address a link names, for a place search: Google search "map of <address>"
 * (where share.google links often end), `/maps/place/<name>`, `/maps/search/<text>` or a text `q=`.
 * Null when the text is only coordinates.
 */
export function placeQueryFromMapsText(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const clean = (v: string | null | undefined) => {
    if (!v) return null;
    let t = v.replace(/\+/g, " ");
    try {
      t = decodeURIComponent(t);
    } catch {
      /* keep */
    }
    t = t.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\s+/g, " ").trim();
    t = t.replace(/^(map of|maps? of|directions to|location of|where is)\s+/i, "").trim();
    if (!t || t.length > 200 || /^-?\d+(\.\d+)?\s*,\s*\+?-?\d+(\.\d+)?$/.test(t)) return null;
    return t;
  };
  const path = url.pathname;
  const segment = /^\/maps\/(?:place|search)\/([^/@?]+)/.exec(path);
  if (segment) return clean(segment[1]);
  if (path === "/search" || path === "/maps" || path.startsWith("/maps/") || url.hostname.toLowerCase().startsWith("maps.")) return clean(url.searchParams.get("q") ?? url.searchParams.get("query"));
  return null;
}
