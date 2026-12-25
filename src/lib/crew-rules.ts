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
