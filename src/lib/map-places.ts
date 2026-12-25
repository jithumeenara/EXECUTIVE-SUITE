// The map and the list of places (REBUILD.md 12). Pure: no database, no Next, no Google.
//
// One place on the map is every record at the same spot (about 11 m) or, without a position, of the
// same name. Only attended and coming programmes are ever in here, and never a private one: the
// server leaves the rest out before this file sees them.

export interface MapProgramme {
  id: string;
  placeId: string;
  title: string;
  /** IST day, "2026-12-24". */
  date: string;
  kind: string;
  status: "done" | "next";
  /** It has an invitation letter or photo. */
  file: boolean;
}
export interface MapWork {
  id: string;
  name: string;
  place: string | null;
  latitude: number | null;
  longitude: number | null;
}
export interface PlaceRow {
  id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  /** When the row was last changed, so that an edit of an older one is refused. */
  updatedAt: string;
}
export interface MapPlace {
  key: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  /** The place records behind it; none when only works are here. */
  rows: { id: string; updatedAt: string }[];
  programmes: Omit<MapProgramme, "placeId">[];
  works: { id: string; name: string }[];
}

const spotKey = (la: number, lo: number) => `p${la.toFixed(4)},${lo.toFixed(4)}`;
const plain = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const has = (p: { latitude: number | null; longitude: number | null }): p is { latitude: number; longitude: number } =>
  p.latitude !== null && p.longitude !== null && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180 && !(p.latitude === 0 && p.longitude === 0);

export function groupPlaces(rows: readonly PlaceRow[], programmes: readonly MapProgramme[], works: readonly MapWork[]): MapPlace[] {
  const all = new Map<string, MapPlace>();
  /** A name → the group with a position, so a record of the same name without one joins it. */
  const named = new Map<string, string>();
  const at = (key: string, name: string, p: { latitude: number | null; longitude: number | null }) => {
    let g = all.get(key);
    if (!g) {
      g = { key, name, latitude: has(p) ? p.latitude : null, longitude: has(p) ? p.longitude : null, rows: [], programmes: [], works: [] };
      all.set(key, g);
    }
    return g;
  };
  const group = (name: string, p: { latitude: number | null; longitude: number | null }) => {
    const n = plain(name);
    if (has(p)) {
      const key = spotKey(p.latitude, p.longitude);
      if (!named.has(n)) named.set(n, key);
      return at(key, name, p);
    }
    const known = named.get(n);
    return known ? all.get(known)! : at(`n${n}`, name, p);
  };

  const ofRow = new Map<string, MapPlace>();
  // Those with a position first, so that the others can join them by name.
  for (const r of [...rows].sort((a, b) => Number(has(b)) - Number(has(a)))) {
    const g = group(r.name, r);
    g.rows.push({ id: r.id, updatedAt: r.updatedAt });
    ofRow.set(r.id, g);
  }
  for (const w of [...works].sort((a, b) => Number(has(b)) - Number(has(a)))) group(w.place || w.name, w).works.push({ id: w.id, name: w.name });
  for (const { placeId, ...p } of programmes) ofRow.get(placeId)?.programmes.push(p);
  for (const g of all.values()) g.programmes.sort((a, b) => b.date.localeCompare(a.date));
  return [...all.values()].sort((a, b) => visits(b) - visits(a) || b.programmes.length - a.programmes.length || a.name.localeCompare(b.name));
}

export const visits = (p: Pick<MapPlace, "programmes">) => p.programmes.filter((x) => x.status === "done").length;

export interface MapFilter {
  done: boolean;
  next: boolean;
  work: boolean;
  /** "" = all. */
  year: string;
  /** "01" to "12", only with a year. */
  month: string;
  kind: string;
}
export const FIRST_FILTER: MapFilter = { done: true, next: false, work: false, year: "", month: "", kind: "" };

/** What the filter leaves: places without anything left are gone. */
export function shownPlaces(places: readonly MapPlace[], f: MapFilter): MapPlace[] {
  const from = f.year ? (f.month ? `${f.year}-${f.month}` : f.year) : "";
  const out: MapPlace[] = [];
  for (const p of places) {
    const programmes = p.programmes.filter((x) => f[x.status] && (!from || x.date.startsWith(from)) && (!f.kind || x.kind === f.kind));
    const works = f.work ? p.works : [];
    if (programmes.length || works.length) out.push({ ...p, programmes, works });
  }
  return out;
}

export interface Pin {
  key: string;
  name: string;
  lat: number;
  lng: number;
  /** Green with a tick, yellow, or blue. */
  kind: "done" | "next" | "work";
  n: number;
}

/** The pins of the shown places: one for its programmes (green when any was attended), one for its works. */
export function pinsOf(shown: readonly MapPlace[]): Pin[] {
  const out: Pin[] = [];
  for (const p of shown) {
    if (!has(p)) continue;
    const at = { key: p.key, name: p.name, lat: p.latitude, lng: p.longitude };
    if (p.programmes.length) out.push({ ...at, kind: visits(p) ? "done" : "next", n: p.programmes.length });
    if (p.works.length) out.push({ ...at, kind: "work", n: p.works.length });
  }
  return out;
}

/** The years there is something to choose, newest first. */
export const yearsOf = (places: readonly MapPlace[]) => [...new Set(places.flatMap((p) => p.programmes.map((x) => x.date.slice(0, 4))))].sort().reverse();
