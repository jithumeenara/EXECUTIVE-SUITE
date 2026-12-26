// In which Indian state is a place, and is it the Parliament building? (REBUILD.md 9: Kerala / Delhi / other state icon.)
// Pure and offline: the outlines are in state-shapes.ts (server only), nothing is asked of Google. Used for lookup, never drawn.

import { STATE_SHAPES } from "./state-shapes";
import { STATE_CODES, STATES, type StateCode } from "./state-names";

/** A point this close to a state (degrees, about 5 km) but in none counts for the nearest one (coast, slivers between shapes). */
const NEAR_DEG = 0.05;
/** The Parliament House complex in New Delhi. */
/** Niyamasabha Mandiram, Palayam (en.wikipedia.org/wiki/Niyamasabha_Mandiram, 26 Dec 2026). */
export const ASSEMBLY = { lat: 8.5067, lng: 76.9487 };
export const PARLIAMENT = { lat: 28.6172, lng: 77.209 };
const PARLIAMENT_M = 450;

// ---------- shapes ----------

interface Ring { pts: Float64Array; minX: number; maxX: number; minY: number; maxY: number }
interface Poly { code: StateCode; rings: Ring[]; area: number }
let polys: Poly[] | null = null;

function decodeRing(s: string): Ring {
  const n = s.split(" ").map(Number);
  const pts = new Float64Array(n.length);
  let x = 0, y = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n.length; i += 2) {
    x += n[i]; y += n[i + 1];
    pts[i] = x / 1e4; pts[i + 1] = y / 1e4;
    minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i]); minY = Math.min(minY, pts[i + 1]); maxY = Math.max(maxY, pts[i + 1]);
  }
  return { pts, minX, maxX, minY, maxY };
}
function load(): Poly[] {
  if (polys) return polys;
  const out: Poly[] = [];
  for (const code of STATE_CODES) {
    for (const p of STATE_SHAPES[code] ?? []) {
      const rings = p.map(decodeRing);
      out.push({ code, rings, area: (rings[0].maxX - rings[0].minX) * (rings[0].maxY - rings[0].minY) });
    }
  }
  return (polys = out);
}
function inRing(r: Ring, x: number, y: number): boolean {
  if (x < r.minX || x > r.maxX || y < r.minY || y > r.maxY) return false;
  const p = r.pts;
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distToRing(r: Ring, x: number, y: number, k: number): number {
  const p = r.pts;
  let best = Infinity;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const ax = p[j] * k, ay = p[j + 1], bx = p[i] * k, by = p[i + 1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((x * k - ax) * dx + (y - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(x * k - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

/** The state a point is in; null outside India. A point within about 5 km of a state counts for the nearest one. */
export function stateAt(lat: number, lng: number): StateCode | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const all = load();
  let found: Poly | null = null;
  for (const p of all) {
    if (found && p.area >= found.area) continue; // the smallest shape that holds the point wins
    if (inRing(p.rings[0], lng, lat) && !p.rings.slice(1).some((h) => inRing(h, lng, lat))) found = p;
  }
  if (found) return found.code;
  const k = Math.cos((lat * Math.PI) / 180);
  let best = NEAR_DEG, code: StateCode | null = null;
  for (const p of all) {
    const r = p.rings[0];
    if (lng < r.minX - NEAR_DEG * 2 || lng > r.maxX + NEAR_DEG * 2 || lat < r.minY - NEAR_DEG || lat > r.maxY + NEAR_DEG) continue;
    const d = distToRing(r, lng, lat, k);
    if (d <= best) { best = d; code = p.code; }
  }
  return code;
}

// ---------- words ----------

const ZW = /[‌‍]/g;
/** Plain form for comparing: lower case, old chillus joined up, the ന്റ spellings made one, punctuation as spaces. */
function plain(s: string): string {
  return s
    .toLowerCase()
    .replace(/([ണനരലള])്‍/g, (_m, c: string) => ({ "ണ": "ൺ", "ന": "ൻ", "ര": "ർ", "ല": "ൽ", "ള": "ൾ" })[c] ?? c)
    .replace(ZW, "")
    .replace(/ൻ്റ|ൻറ/g, "ന്റ")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NOT_WORD = "[\\p{L}\\p{M}\\p{N}]";
// Malayalam names take endings: കേരളത്തിൽ, ഡൽഹിയിൽ, തമിഴ്നാട്ടിലെ, ഗോവയിലാണ്. Only these are allowed, so ഗോവണി is not ഗോവ.
const ML_BASE = "(?:യ|ത്ത|്ട|ട്ട|്ത)?";
const ML_TAIL = "(?:ിൽ|ിലെ|ിലാണ്|ിലേക്ക്|ിലേക്ക|ിന്റെ|ിനെ|ിന്|ിൽനിന്ന്|ുടെ|ും|ൽ|ക്ക്|ക്ക|ാണ്)?";

interface Alias { code: StateCode; re: RegExp; len: number }
let aliases: Alias[] | null = null;
function loadAliases(): Alias[] {
  if (aliases) return aliases;
  const out: Alias[] = [];
  for (const code of STATE_CODES) {
    const s = STATES[code];
    for (const w of new Set([s.en, ...s.enWords].map(plain))) {
      out.push({ code, len: w.length, re: new RegExp(`(?<!${NOT_WORD})${escape(w)}(?!${NOT_WORD})`, "gu") });
    }
    for (const w of new Set([s.ml, ...s.mlWords].map(plain))) {
      const stem = w.replace(/[്ം]$/u, "");
      const re = `(?<!${NOT_WORD})(?:${escape(w)}|${escape(stem)}${ML_BASE}${ML_TAIL})(?!${NOT_WORD})`;
      out.push({ code, len: w.length, re: new RegExp(re, "gu") });
    }
  }
  return (aliases = out);
}
interface Hit { code: StateCode; start: number; end: number }
function hits(text: string): Hit[] {
  const out: Hit[] = [];
  for (const a of loadAliases()) {
    a.re.lastIndex = 0;
    for (let m = a.re.exec(text); m; m = a.re.exec(text)) {
      out.push({ code: a.code, start: m.index, end: m.index + m[0].length });
      if (m[0].length === 0) a.re.lastIndex++;
    }
  }
  return out;
}

/** The last state named in an address, English or Malayalam ("…, Vadakara, Kerala 673101, India"); null if none. */
export function stateFromText(address: string | null): StateCode | null {
  if (!address) return null;
  const text = plain(address);
  let best: Hit | null = null;
  for (const h of hits(text)) if (!best || h.end > best.end || (h.end === best.end && h.start < best.start)) best = h;
  return best ? best.code : null;
}

/** The parts of a typed name, split at commas, without a trailing "India" or pin code part. */
function parts(name: string): string[] {
  const list = name.split(",").map(plain).filter(Boolean);
  while (list.length > 1 && /^(?:india|ഇന്ത്യ|\d{6})$/u.test(list[list.length - 1])) list.pop();
  if (list.length) list[list.length - 1] = list[list.length - 1].replace(/ \d{6}$/, "");
  return list;
}
function whole(part: string): StateCode | null {
  const h = hits(part).filter((x) => x.start === 0 && x.end === part.length);
  return h.length ? h[0].code : null;
}

const PARLIAMENT_NAMES = new Set(
  ["parliament", "parliament house", "parliament of india", "parliament house complex", "sansad bhavan", "sansad bhawan", "samvidhan sadan", "samvidhan sadan central hall",
    "പാർലമെന്റ്", "പാർലമെന്റ് മന്ദിരം", "പാർലമെന്റ് ഹൗസ്", "പാർലമെന്റ് മന്ദിരം ന്യൂഡൽഹി", "സൻസദ് ഭവൻ", "സംവിധാൻ സദൻ"].map(plain),
);
function parliamentName(name: string): boolean {
  const p = parts(name);
  while (p.length > 1 && whole(p[p.length - 1]) === "DL") p.pop();
  return p.length === 1 && PARLIAMENT_NAMES.has(p[0]);
}

/** The state of a bare place name typed by hand, only when certain: the name is, or ends after a comma with, a state name, New Delhi or Delhi; or it is the Parliament building. */
export function stateFromName(name: string): StateCode | null {
  if (!name || !name.trim()) return null;
  if (parliamentName(name)) return "DL";
  const p = parts(name);
  return p.length ? whole(p[p.length - 1]) : null;
}

function metres(lat: number, lng: number): number {
  const dy = (lat - PARLIAMENT.lat) * 111_200;
  const dx = (lng - PARLIAMENT.lng) * 111_200 * Math.cos((PARLIAMENT.lat * Math.PI) / 180);
  return Math.hypot(dx, dy);
}
const hasPoint = (p: { latitude: number | null; longitude: number | null }) => p.latitude != null && p.longitude != null && Number.isFinite(p.latitude) && Number.isFinite(p.longitude);

/** The Parliament House complex: within about 450 m of it, or (without coordinates) a name that is certainly the building. */
export function isParliament(place: { name: string; latitude: number | null; longitude: number | null }): boolean {
  if (hasPoint(place)) return metres(place.latitude as number, place.longitude as number) <= PARLIAMENT_M;
  return parliamentName(place.name ?? "");
}

/** Where a place is: coordinates first, then the address, then the name. `parliament` is only true in Delhi. */
export function regionOf(place: { name: string; address: string | null; latitude: number | null; longitude: number | null }): { state: StateCode; parliament: boolean } | null {
  const state = (hasPoint(place) ? stateAt(place.latitude as number, place.longitude as number) : null) ?? stateFromText(place.address) ?? stateFromName(place.name ?? "");
  if (!state) return null;
  const parliament = isParliament(place);
  return parliament ? { state: "DL", parliament } : { state, parliament: false };
}
