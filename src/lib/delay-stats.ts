// Delay and answer-time figures for the reports. Pure: no database, no clock.

/** A departure, arrival or start is late when it is more than this many minutes after the plan. */
export const LATE_AFTER_MIN = 10;

/** Middle value (the two middle ones averaged); null for nothing. */
export function median(values: number[]): number | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

const minutesBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 60000);

/** Whole minutes the actual time is after the planned one (negative: early); null when not recorded. */
export function delayMinutes(planned: Date, actual: Date | null | undefined): number | null {
  return actual ? minutesBetween(planned, actual) : null;
}

export type Punctuality = { onTime: number; late: number; notMarked: number; avgLate: number | null; longest: number | null };

function punctuality(delays: (number | null)[]): Punctuality {
  const marked = delays.filter((d): d is number => d !== null);
  const late = marked.filter((d) => d > LATE_AFTER_MIN);
  return {
    onTime: marked.length - late.length,
    late: late.length,
    notMarked: delays.length - marked.length,
    avgLate: late.length ? Math.round((late.reduce((s, d) => s + d, 0) / late.length) * 10) / 10 : null,
    longest: marked.length ? Math.max(0, ...marked) : null,
  };
}

export type TripInput = {
  mode: string;
  /** Names of the drivers of its legs. */
  drivers: string[];
  km: number;
  travelMinutes: number;
  plannedDeparture: Date;
  plannedArrival: Date;
  actualDeparture: Date | null;
  actualArrival: Date | null;
};

export type TripStats = { trips: number; km: number; travelMinutes: number; departure: Punctuality; arrival: Punctuality };

function tripStats(trips: TripInput[]): TripStats {
  return {
    trips: trips.length,
    km: trips.reduce((s, t) => s + (t.km || 0), 0),
    travelMinutes: trips.reduce((s, t) => s + t.travelMinutes, 0),
    departure: punctuality(trips.map((t) => delayMinutes(t.plannedDeparture, t.actualDeparture))),
    arrival: punctuality(trips.map((t) => delayMinutes(t.plannedArrival, t.actualArrival))),
  };
}

function grouped(map: Map<string, TripInput[]>): { key: string; stats: TripStats }[] {
  return [...map.entries()]
    .map(([key, list]) => ({ key, stats: tripStats(list) }))
    .sort((a, b) => b.stats.trips - a.stats.trips || a.key.localeCompare(b.key));
}

/** Totals, then per travel mode and per driver (a trip counts once for each of its drivers). */
export function summariseTrips(trips: TripInput[]) {
  const byMode = new Map<string, TripInput[]>();
  const byDriver = new Map<string, TripInput[]>();
  for (const t of trips) {
    byMode.set(t.mode, [...(byMode.get(t.mode) ?? []), t]);
    for (const name of new Set(t.drivers)) byDriver.set(name, [...(byDriver.get(name) ?? []), t]);
  }
  return { total: tripStats(trips), byMode: grouped(byMode), byDriver: grouped(byDriver) };
}

export type ProgrammeInput = {
  id: string;
  title: string;
  officialStart: Date;
  events: { toStatus: string; createdAt: Date; minutes: number | null }[];
};

/** Late starts (first ONGOING mark more than 10 minutes after the official start) and running over. */
export function summariseProgrammes(programmes: ProgrammeInput[]) {
  let started = 0;
  let ranOver = 0;
  let ranOverMinutes = 0;
  let longestOver = 0;
  const lateRows: { id: string; title: string; minutes: number }[] = [];
  for (const p of programmes) {
    const first = p.events.filter((e) => e.toStatus === "ONGOING").sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
    if (first) {
      started += 1;
      const late = minutesBetween(p.officialStart, first.createdAt);
      if (late > LATE_AFTER_MIN) lateRows.push({ id: p.id, title: p.title, minutes: late });
    }
    const added = p.events.reduce((s, e) => s + (e.minutes && e.minutes > 0 ? e.minutes : 0), 0);
    if (added > 0) {
      ranOver += 1;
      ranOverMinutes += added;
      longestOver = Math.max(longestOver, added);
    }
  }
  return { total: programmes.length, started, lateStarts: lateRows.length, ranOver, ranOverMinutes, longestOver, lateRows };
}

/** Per key: how many, the median and the longest time between two moments (minutes, never negative). */
export function groupDurations(rows: { key: string; from: Date; to: Date }[]) {
  const by = new Map<string, number[]>();
  for (const r of rows) by.set(r.key, [...(by.get(r.key) ?? []), Math.max(0, minutesBetween(r.from, r.to))]);
  return [...by.entries()]
    .map(([key, v]) => ({ key, count: v.length, median: median(v) ?? 0, longest: Math.max(...v) }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
