import { MAX_ALONG } from "@/lib/trip-rules";

// Who goes along carries on through the day (DECISIONS 34). Pure. The car and its driver have a rule of
// their own (src/lib/day-cars.ts).

/**
 * Those going along on a later programme of the day after an earlier one went from `was` to `now`; null when
 * it stays as it is. Without a trip of its own it takes all of them. Otherwise only what changed goes on:
 * somebody who joins goes along from there on, somebody taken off is taken off.
 */
export function carried(later: readonly string[] | null, was: readonly string[], now: readonly string[]): string[] | null {
  if (!later) return now.length ? [...now] : null;
  const next = [...later.filter((x) => !(was.includes(x) && !now.includes(x))), ...now.filter((x) => !was.includes(x) && !later.includes(x))].slice(0, MAX_ALONG);
  return next.length === later.length && next.every((x) => later.includes(x)) ? null : next;
}

/** Who is along on a day, each name once, the trips in the order of the day ("Who is along today"). */
export function namesOfDay(trips: readonly { driver: string | null; vehicle: string | null; people: readonly string[] }[]): { people: string[]; drivers: string[]; vehicles: string[] } {
  const once = (list: (string | null)[]) => [...new Set(list.filter((x): x is string => !!x))];
  const drivers = once(trips.map((t) => t.driver));
  return { people: once(trips.flatMap((t) => t.people)).filter((x) => !drivers.includes(x)), drivers, vehicles: once(trips.map((t) => t.vehicle)) };
}
