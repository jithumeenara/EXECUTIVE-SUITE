// The car sheet as it is posted (UPDATE9, A). Pure. Ids are only shaped here; the server checks that they exist.
import { isUuid } from "./ids";
import { maskPhones } from "./mask-phones";
import { addDaysKey, parseDateKey } from "./time";

export const CAR_KINDS = ["list", "other", "none", "usual"] as const;
/** A stand-in "until a date": at most so many days ahead. */
export const STAND_IN_DAYS = 60;
export const WORDS_MAX = 160;

export interface CarForm {
  kind: (typeof CAR_KINDS)[number];
  driverId: string | null;
  vehicleId: string | null;
  words: string | null;
}
type Check = { ok: true; value: CarForm } | { ok: false; say: "invalid" | "carChoose" | "carWords" | "noPhoneHere"; fields?: string[] };

export function checkCar(input: { kind: string; driver: string; vehicle: string; words: string }): Check {
  const kind = CAR_KINDS.find((k) => k === input.kind);
  if (!kind) return { ok: false, say: "invalid" };
  const none = { driverId: null, vehicleId: null, words: null };
  if (kind === "none" || kind === "usual") return { ok: true, value: { kind, ...none } };
  if (kind === "other") {
    const words = input.words.replace(/\s+/g, " ").trim();
    if (!words || words.length > WORDS_MAX) return { ok: false, say: "carWords", fields: ["words"] };
    // Printed on the day sheet as it is: a number belongs with the person, where it is kept closed.
    if (maskPhones(words) !== words) return { ok: false, say: "noPhoneHere", fields: ["words"] };
    return { ok: true, value: { kind, ...none, words } };
  }
  const [driver, vehicle] = [input.driver.trim(), input.vehicle.trim()];
  if ((driver && !isUuid(driver)) || (vehicle && !isUuid(vehicle))) return { ok: false, say: "invalid" };
  if (!driver && !vehicle) return { ok: false, say: "carChoose" };
  return { ok: true, value: { kind, driverId: driver || null, vehicleId: vehicle || null, words: null } };
}

/** The last day of a stand-in; null: only this day. "bad": before it, or too far ahead. */
export function checkUntil(day: string, until: string): string | null | "bad" {
  if (!until || until === day) return null;
  if (!parseDateKey(until) || until < day || until > addDaysKey(day, STAND_IN_DAYS)) return "bad";
  return until;
}
