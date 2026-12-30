// Works on the way (REBUILD.md 8, alert "onTheWay"). Pure: no database, no Next, no Google.
//
// The way of a day is the list of its places in time order (the starting place of the first trip,
// then every programme place). A work counts when it lies within the chosen distance of that way,
// measured as a straight line to the nearest part of it: the nearest of the places, or the nearest
// point on the line between two neighbouring places. Nothing here asks Google. The kept road km of
// a leg (road_routes), when there is one, only tells how winding that leg is, so the extra km of a
// detour are not understated. A road line (polyline) is NOT needed for this version; it would be
// needed only for an exact "distance from the road", which costs a Routes call with polyline fields
// (Pro price) for every leg, so it is left out.
//
// Straight lines are wrong where the road bends far from the chord (long legs along the coast or
// over the ghats): such a leg is marked `approx` and the screen says "about".
import { AVERAGE_SPEED_KMH, ROAD_FACTOR, haversineKm, type Point } from "./travel-estimate";

/** The distance a work may be from the way (setting; default 50 km, REBUILD.md 8). */
export const DEFAULT_RADIUS_KM = 50;
export const MIN_RADIUS_KM = 1;
export const MAX_RADIUS_KM = 300;
/** Works named in one message; the rest are "and N more" with a link. */
export const MESSAGE_LIMIT = 5;
/** Works listed in the sheet on a programme or in the form. */
export const SHEET_LIMIT = 20;
/** Places closer than this to the one before are one place. */
export const SAME_PLACE_KM = 0.2;
/** A day whose way is shorter than this is not a travel day: no morning message. */
export const MIN_TRAVEL_DAY_KM = 30;
/** A leg this long is drawn straight where the road may bend a lot. */
export const LONG_LEG_KM = 150;
/** A kept road that is this much longer than the straight line is a winding one. */
export const WINDING_FACTOR = 1.25;
/** The road is never taken as shorter or more winding than this, so one odd answer cannot mislead. */
const FACTOR_MIN = 1.1;
const FACTOR_MAX = 2;

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

/** A usable place on the map: real numbers in range, and not the (0, 0) of "nothing typed". */
export function hasPosition(p: { latitude?: number | null; longitude?: number | null } | null | undefined): p is Point {
  if (!p) return false;
  const { latitude: la, longitude: lo } = p;
  if (typeof la !== "number" || typeof lo !== "number" || !Number.isFinite(la) || !Number.isFinite(lo)) return false;
  if (la < -90 || la > 90 || lo < -180 || lo > 180) return false;
  return !(la === 0 && lo === 0);
}

/** The distance setting as typed or stored; anything unusable gives the default. */
export function clampRadius(v: unknown): number {
  const n = typeof v === "string" && /^\d{1,3}(\.\d)?$/.test(v.trim()) ? Number(v) : typeof v === "number" ? v : NaN;
  if (!Number.isFinite(n)) return DEFAULT_RADIUS_KM;
  return Math.min(MAX_RADIUS_KM, Math.max(MIN_RADIUS_KM, n));
}

/** One decimal, for sorting and showing: two works 20.04 and 20.01 km away are equally near. */
const tenth = (km: number) => Math.round(km * 10) / 10;

// ---- the way ----

/** The places of a day in time order, without gaps and without the same place twice in a row. */
export function cleanWay(points: readonly (Point | null | undefined)[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    if (!hasPosition(p)) continue;
    const last = out[out.length - 1];
    if (last && haversineKm(last, p) < SAME_PLACE_KM) continue;
    out.push({ latitude: p.latitude, longitude: p.longitude });
  }
  return out;
}

/** The length of the way in km, straight line leg by leg. */
export function wayKm(way: readonly Point[]): number {
  let km = 0;
  for (let i = 1; i < way.length; i++) km += haversineKm(way[i - 1], way[i]);
  return km;
}

/** A travel day has places far enough apart to be worth a message. */
export const isTravelDay = (way: readonly Point[], minKm = MIN_TRAVEL_DAY_KM) => way.length >= 2 && wayKm(way) >= minKm;

export type Part = "start" | "along" | "end" | "stop";

export interface Nearest {
  km: number;
  /** Index of the leg (way[leg] → way[leg + 1]); 0 for a way of one place. */
  leg: number;
  /** "along": beside the line between two places; "start"/"end": nearest the first/last place of the way; "stop": nearest a place in the middle. */
  part: Part;
}

const bearing = (a: Point, b: Point) => {
  const f1 = rad(a.latitude);
  const f2 = rad(b.latitude);
  const dl = rad(b.longitude - a.longitude);
  return Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl));
};

/**
 * How far a point is from the line between a and b (the great circle, so a leg of 500 km is not
 * bent by the map), the nearest end when it lies beyond one: "behind the start" is measured to the
 * start, never to the line's extension.
 */
export function distanceToLeg(p: Point, a: Point, b: Point): { km: number; end: "from" | "to" | null } {
  const ab = haversineKm(a, b);
  const ap = haversineKm(a, p);
  if (ab < 1e-6) return { km: ap, end: "from" };
  const bp = haversineKm(b, p);
  if (ap < 1e-6) return { km: 0, end: "from" };
  if (bp < 1e-6) return { km: 0, end: "to" };
  const cross = Math.asin(Math.min(1, Math.max(-1, Math.sin(ap / R) * Math.sin(bearing(a, p) - bearing(a, b))))) * R;
  const sinCross = Math.cos(cross / R);
  const along = sinCross < 1e-12 ? 0 : Math.acos(Math.min(1, Math.max(-1, Math.cos(ap / R) / sinCross))) * R;
  // Behind the start: the angle between the leg and the way to the point is more than 90 degrees.
  const behind = Math.cos(bearing(a, p) - bearing(a, b)) < 0;
  if (behind) return { km: ap, end: "from" };
  if (along > ab) return { km: bp, end: "to" };
  return { km: Math.abs(cross), end: null };
}

/** The nearest part of the way; null for a way with no place. */
export function nearestOnWay(p: Point, way: readonly Point[]): Nearest | null {
  if (!way.length) return null;
  if (way.length === 1) return { km: haversineKm(p, way[0]), leg: 0, part: "start" };
  let best: Nearest | null = null;
  for (let i = 0; i + 1 < way.length; i++) {
    const d = distanceToLeg(p, way[i], way[i + 1]);
    const part: Part = d.end === null ? "along" : d.end === "from" ? (i === 0 ? "start" : "stop") : i + 2 === way.length ? "end" : "stop";
    // Strictly nearer wins: on a tie the earlier leg stays, so the answer never flips.
    if (!best || tenth(d.km) < tenth(best.km)) best = { km: d.km, leg: i, part };
  }
  return best;
}

// ---- the works ----

export interface WayWork {
  id: string;
  name: string;
  place: string | null;
  latitude: number | null;
  longitude: number | null;
  /** On its final stage (finished or bill passed). */
  finished: boolean;
  /** Removed from the list (Work.removedAt). */
  removed: boolean;
}

export interface Leg {
  /** The kept Google road km between the two places of this leg; null/absent: none kept. */
  roadKm?: number | null;
}

export interface Found {
  id: string;
  distanceKm: number;
  /** Extra km by road to go to the work and come back to the way. */
  detourKm: number;
  /** Extra minutes by road at the average speed, rounded up to 5. */
  detourMinutes: number;
  part: Part;
  leg: number;
  /** The nearest leg is long or winding: the straight line may be far from the road. */
  approx: boolean;
}

export interface Options {
  radiusKm?: number;
  /** The setting "include finished works". */
  includeFinished?: boolean;
  /** At most this many are returned (the rest are counted in `more`). 0 or less: no limit. */
  limit?: number;
  /** Kept road km for each leg of the way (same order); shorter or missing entries mean none. */
  legs?: readonly Leg[];
}

export interface Result {
  found: Found[];
  /** Works within the distance that did not fit the limit. */
  more: number;
  /** Works that cannot be placed (no position), so the screen can say so instead of showing nothing. */
  noPosition: number;
  /** Works left out because they are finished or removed. */
  left: { finished: number; removed: number };
}

/** The road is longer than the straight line by this factor on one leg. */
export function legFactor(from: Point, to: Point, leg?: Leg): number {
  const straight = haversineKm(from, to);
  const road = leg?.roadKm;
  if (typeof road !== "number" || !Number.isFinite(road) || road <= 0 || straight < 1) return ROAD_FACTOR;
  return Math.min(FACTOR_MAX, Math.max(FACTOR_MIN, road / straight));
}

const ceil5 = (m: number) => Math.ceil(m / 5) * 5;

/** The extra km (straight) of going from the way to the point and back: the cheapest way in. */
function detourStraight(p: Point, way: readonly Point[], near: Nearest): number {
  if (way.length === 1) return 2 * haversineKm(p, way[0]);
  const a = way[near.leg];
  const b = way[near.leg + 1];
  const via = haversineKm(a, p) + haversineKm(p, b) - haversineKm(a, b);
  // A work beside a place (start, stop or end) is visited and left again: there and back.
  return near.part === "along" ? via : Math.min(via, 2 * near.km);
}

/**
 * Which works are near the way, nearest first. Finished and removed works do not count unless
 * `includeFinished` (removed never); a work without a position cannot be placed and is counted in
 * `noPosition`. Ties on distance (to 0.1 km) go to the smaller detour, then the name, then the id.
 */
export function worksOnTheWay(works: readonly WayWork[], way: readonly Point[], opts: Options = {}): Result {
  const radius = clampRadius(opts.radiusKm ?? DEFAULT_RADIUS_KM);
  const result: Result = { found: [], more: 0, noPosition: 0, left: { finished: 0, removed: 0 } };
  if (!way.length) return result;
  const seen = new Set<string>();
  const hits: { f: Found; name: string }[] = [];
  for (const w of works) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    if (w.removed) {
      result.left.removed++;
      continue;
    }
    if (w.finished && !opts.includeFinished) {
      result.left.finished++;
      continue;
    }
    if (!hasPosition(w)) {
      result.noPosition++;
      continue;
    }
    const p = { latitude: w.latitude as number, longitude: w.longitude as number };
    const near = nearestOnWay(p, way);
    if (!near || tenth(near.km) > radius) continue;
    const a = way[near.leg];
    const b = way[near.leg + 1] ?? a;
    const factor = legFactor(a, b, opts.legs?.[near.leg]);
    const roadKm = detourStraight(p, way, near) * factor;
    const long = haversineKm(a, b) >= LONG_LEG_KM;
    const winding = factor > WINDING_FACTOR && opts.legs?.[near.leg]?.roadKm != null;
    hits.push({
      name: w.name,
      f: { id: w.id, distanceKm: tenth(near.km), detourKm: tenth(roadKm), detourMinutes: ceil5((roadKm / AVERAGE_SPEED_KMH) * 60), part: near.part, leg: near.leg, approx: near.part === "along" && (long || winding) },
    });
  }
  hits.sort((x, y) => x.f.distanceKm - y.f.distanceKm || x.f.detourKm - y.f.detourKm || (x.name < y.name ? -1 : x.name > y.name ? 1 : 0) || (x.f.id < y.f.id ? -1 : 1));
  const limit = opts.limit && opts.limit > 0 ? opts.limit : Infinity;
  result.found = hits.slice(0, limit).map((h) => h.f);
  result.more = Math.max(0, hits.length - result.found.length);
  return result;
}

// ---- once a day, one message ----

/** The alert of a day. One for each IST day: works found later the same day wait for tomorrow. */
export const onTheWayKey = (day: string) => `onTheWay:${day}`;

/** One work as the message names it (amounts in paise). */
export interface WayFact {
  id: string;
  name: string;
  place: string | null;
  km: number;
  /** The way is long there: the message says "about". */
  approx: boolean;
  amount: number;
  spent: number;
  stage: string | null;
  officer: string | null;
  /** Where a stop fits: "HH:MM" from and until, after and before which programme. */
  at?: string | null;
  until?: string | null;
  after?: string | null;
  before?: string | null;
}

/** The flat facts an alert keeps (Json of the alert row): the works as `w0`…`w4` with their name, place, km and money. */
export type WayFacts = Record<string, string | number | boolean | null>;

export function wayFacts(day: string, works: readonly WayFact[], more: number): WayFacts {
  const f: WayFacts = { day, more };
  works.slice(0, MESSAGE_LIMIT).forEach((w, i) => {
    f[`w${i}`] = w.id;
    f[`n${i}`] = w.name;
    f[`p${i}`] = w.place;
    f[`k${i}`] = w.km;
    f[`a${i}`] = w.approx;
    f[`m${i}`] = w.amount;
    f[`x${i}`] = w.spent;
    f[`s${i}`] = w.stage;
    f[`o${i}`] = w.officer;
    f[`f${i}`] = w.at ?? null;
    f[`u${i}`] = w.until ?? null;
    f[`b${i}`] = w.after ?? null;
    f[`c${i}`] = w.before ?? null;
  });
  return f;
}

/** The works named in an alert's facts, in the order they were kept; nothing for broken facts. */
export function readWayFacts(f: WayFacts): WayFact[] {
  const out: WayFact[] = [];
  const words = (v: unknown) => (typeof v === "string" && v ? v : null);
  for (let i = 0; i < MESSAGE_LIMIT; i++) {
    const id = words(f[`w${i}`]);
    if (!id) break;
    out.push({ id, name: String(f[`n${i}`] ?? ""), place: words(f[`p${i}`]), km: Number(f[`k${i}`] ?? 0), approx: f[`a${i}`] === true, amount: Number(f[`m${i}`] ?? 0), spent: Number(f[`x${i}`] ?? 0), stage: words(f[`s${i}`]), officer: words(f[`o${i}`]), at: words(f[`f${i}`]), until: words(f[`u${i}`]), after: words(f[`b${i}`]), before: words(f[`c${i}`]) });
  }
  return out;
}

/** A place typed as numbers from a map says nothing to people: only its name is shown. */
export const placeWords = (place: string | null): string | null => (place && /^\s*-?\d{1,3}(\.\d+)?\s*[,\s]\s*-?\d{1,3}(\.\d+)?\s*$/.test(place) ? null : place);
