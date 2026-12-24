// Travel of one programme (REBUILD.md 13, pictures app-18 and app-19). Pure, so it is easy to test.
// The office chooses the driver, the vehicle and who goes along, and may type its own km and
// minutes (they win over the map estimate). "Left" and "Arrived" are marked by a person; the app
// never marks them by itself and never changes the programme's official times.

import { isUuid } from "./ids";

/** Who may be chosen as people going along, at most. */
export const MAX_ALONG = 20;
/** "Arrived" counts only this long after "Left" (a double tap is not a trip). */
export const ARRIVE_AFTER_MIN = 2;
/** Marks are taken from this long before the programme starts … */
export const MARK_FROM_HOURS = 12;
/** … until this long after it ends. */
export const MARK_UNTIL_HOURS = 12;

export const PERSON_ROLES = ["driver", "gunman", "pa", "photographer", "staff", "other"] as const;
export type PersonRole = (typeof PERSON_ROLES)[number];

export interface TripForm {
  driverId: string | null;
  vehicleId: string | null;
  people: string[];
  ownKm: number | null;
  ownMinutes: number | null;
  /** The starting place as typed (only for the first programme of a day); "" = none. */
  from: string | null;
}

type Check = { ok: true; value: TripForm } | { ok: false; say: "invalid" | "kmWrong" | "minutesWrong" | "tooManyAlong"; fields?: string[] };

const whole = (v: string, min: number, max: number): number | null | "bad" => {
  const s = v.trim();
  if (s === "") return null;
  if (!/^\d{1,5}$/.test(s)) return "bad";
  const n = Number(s);
  return n < min || n > max ? "bad" : n;
};

/** Reads the travel sheet. Ids are only shaped here; the server checks that they exist. */
export function checkTrip(input: { driver?: string; vehicle?: string; people?: string[]; km?: string; minutes?: string; from?: string }): Check {
  const driver = (input.driver ?? "").trim();
  const vehicle = (input.vehicle ?? "").trim();
  if (driver && !isUuid(driver)) return { ok: false, say: "invalid" };
  if (vehicle && !isUuid(vehicle)) return { ok: false, say: "invalid" };
  const people = [...new Set((input.people ?? []).map((p) => p.trim()).filter(Boolean))];
  if (people.some((p) => !isUuid(p))) return { ok: false, say: "invalid" };
  if (people.length > MAX_ALONG) return { ok: false, say: "tooManyAlong" };
  const km = whole(input.km ?? "", 0, 5000);
  if (km === "bad") return { ok: false, say: "kmWrong", fields: ["km"] };
  const minutes = whole(input.minutes ?? "", 1, 2880);
  if (minutes === "bad") return { ok: false, say: "minutesWrong", fields: ["minutes"] };
  const from = (input.from ?? "").trim().replace(/\s+/g, " ").slice(0, 300) || null;
  return {
    ok: true,
    // The driver is not also "going along".
    value: { driverId: driver || null, vehicleId: vehicle || null, people: people.filter((p) => p !== driver), ownKm: km, ownMinutes: minutes, from },
  };
}

export type TripStep = "left" | "arrived";

export interface MarkState {
  departedAt: Date | null;
  arrivedAt: Date | null;
}

/** What the one button does now: "left", then "arrived", then nothing. */
export const nextStep = (t: MarkState | null): TripStep | null => (!t?.departedAt ? "left" : !t.arrivedAt ? "arrived" : null);

type MarkCheck = { ok: true } | { ok: false; say: "tripTooEarly" | "tripTooLate" | "tripMarkedAlready" | "tripArriveSoon" | "tripNotLive" };

/**
 * May this step be marked now? `shown` is the step the page showed, so a repeated or stale tap does
 * nothing the second time.
 */
export function mayMark(shown: TripStep, t: MarkState | null, p: { startsAt: Date; endsAt: Date; status: string }, now: Date): MarkCheck {
  if (p.status === "cancelled" || p.status === "postponed") return { ok: false, say: "tripNotLive" };
  if (now.getTime() < p.startsAt.getTime() - MARK_FROM_HOURS * 3_600_000) return { ok: false, say: "tripTooEarly" };
  if (now.getTime() > p.endsAt.getTime() + MARK_UNTIL_HOURS * 3_600_000) return { ok: false, say: "tripTooLate" };
  if (nextStep(t) !== shown) return { ok: false, say: "tripMarkedAlready" };
  if (shown === "arrived" && t?.departedAt && now.getTime() < t.departedAt.getTime() + ARRIVE_AFTER_MIN * 60_000) return { ok: false, say: "tripArriveSoon" };
  return { ok: true };
}

/** Two time spans overlap (end exclusive). */
export const overlaps = (a: { from: Date; to: Date }, b: { from: Date; to: Date }) => a.from < b.to && b.from < a.to;
