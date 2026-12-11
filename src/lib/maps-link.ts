// Coordinates from a Google Maps link pasted into the venue form. No API and no key: a full link
// carries the position in its text; a short share link (maps.app.goo.gl) is followed to the full
// link by the server (src/server/maps-link.ts), only ever to Google Maps hosts.

export interface LatLng {
  lat: number;
  lng: number;
}

/** A position read from a link. `approx`: only the centre of the map view, not a pin or a place. */
export interface FoundPosition extends LatLng {
  approx: boolean;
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
const SHORT_HOSTS = new Set(["maps.app.goo.gl", "goo.gl"]);

/** The link as a URL, if it is an https (or http) link to Google Maps or a Google short link. */
export function parseMapsLink(text: string): { url: URL; short: boolean } | null {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 2000) return null;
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
  if (host.startsWith("maps.") || url.pathname.startsWith("/maps")) return { url, short: false };
  return null;
}

/** True for a host the server may follow a redirect to. */
export function isFollowableHost(host: string): boolean {
  const h = host.toLowerCase();
  return MAPS_HOSTS.has(h) || SHORT_HOSTS.has(h);
}

const NUM = String.raw`(-?\d{1,3}(?:\.\d+)?)`;

function valid(lat: number, lng: number, approx: boolean): FoundPosition | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, approx };
}

/**
 * The position in a Google Maps link, best first: the dropped pin (`!3d…!4d…`), a "lat,lng" query
 * (`q`, `query`, `ll`, `destination`, `daddr`, or `/search/lat,lng`, `/place/lat,lng`), then the map
 * centre (`@lat,lng`, marked approx). A directions link gives its destination, never its start.
 * Patterns are anchored and bounded (no nested repetition), so a long text cannot stall them.
 */
export function coordsFromMapsText(text: string): FoundPosition | null {
  let decoded = text;
  try {
    decoded = decodeURIComponent(text);
  } catch {
    /* keep the raw text */
  }
  const pin = new RegExp(String.raw`!3d${NUM}!4d${NUM}`).exec(decoded);
  if (pin) return valid(Number(pin[1]), Number(pin[2]), false);
  const pair = String.raw` {0,3}${NUM} {0,3}, {0,3}\+?${NUM}`;
  const query = new RegExp(String.raw`[?&](?:q|query|ll|destination|daddr)=(?:loc:)?${pair}(?=[&#"\s]|$)`).exec(decoded);
  if (query) return valid(Number(query[1]), Number(query[2]), false);
  const search = new RegExp(String.raw`/maps/(?:search|place)/${pair}(?=[/?,]|$)`).exec(decoded);
  if (search) return valid(Number(search[1]), Number(search[2]), false);
  // A directions link without a destination position: its "@" is only the view, often the start.
  if (/\/maps\/dir\//.test(decoded)) return null;
  const centre = new RegExp(String.raw`@${NUM},${NUM}(?=,|z|$)`).exec(decoded);
  if (centre) return valid(Number(centre[1]), Number(centre[2]), true);
  return null;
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
