import { MAX_ALONG } from "@/lib/trip-rules";

// Who drives, which vehicle and who goes along carry on through the day (DECISIONS 34). Pure.

export interface Crew {
  driverId: string | null;
  vehicleId: string | null;
  people: string[];
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));
export const sameCrew = (a: Crew, b: Crew) => a.driverId === b.driverId && a.vehicleId === b.vehicleId && same(a.people, b.people);
export const noCrew = (c: Crew) => !c.driverId && !c.vehicleId && c.people.length === 0;

/** A flight or a train takes the member away: the driver and the vehicle stay behind, the people go on. */
export const leavesCar = (legs: readonly { mode: string }[]) => legs.some((l) => l.mode === "flight" || l.mode === "train");
export const withoutCar = (c: Crew): Crew => ({ driverId: null, vehicleId: null, people: c.people });

/**
 * The crew of a later programme of the day after an earlier one went from `was` to `now`; null when
 * it stays as it is. Without a trip of its own it takes everything. Otherwise only what changed goes
 * on, and only where the later one still had the same: a driver or vehicle chosen for that programme
 * alone stays. Somebody who joins goes along from there on; somebody taken off is taken off.
 */
export function carried(later: Crew | null, was: Crew, now: Crew): Crew | null {
  if (!later) return noCrew(now) ? null : now;
  const pick = (k: "driverId" | "vehicleId") => (was[k] !== now[k] && later[k] === was[k] ? now[k] : later[k]);
  const driverId = pick("driverId");
  const joined = now.people.filter((x) => !was.people.includes(x) && !later.people.includes(x));
  const people = [...later.people.filter((x) => !(was.people.includes(x) && !now.people.includes(x))), ...joined].filter((x) => x !== driverId).slice(0, MAX_ALONG);
  const next = { driverId, vehicleId: pick("vehicleId"), people };
  return sameCrew(next, later) ? null : next;
}

/** Who is along on a day, each name once, the trips in the order of the day ("Who is along today"). */
export function namesOfDay(trips: readonly { driver: string | null; vehicle: string | null; people: readonly string[] }[]): { people: string[]; drivers: string[]; vehicles: string[] } {
  const once = (list: (string | null)[]) => [...new Set(list.filter((x): x is string => !!x))];
  const drivers = once(trips.map((t) => t.driver));
  return { people: once(trips.flatMap((t) => t.people)).filter((x) => !drivers.includes(x)), drivers, vehicles: once(trips.map((t) => t.vehicle)) };
}
