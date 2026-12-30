// Travel of one programme (REBUILD.md 13, pictures app-18 and app-19). Pure, so it is easy to test.
// The office chooses the car (src/lib/day-cars.ts) and who goes along, and may type its own km and
// minutes (they win over the map estimate). "Left" and "Arrived" are marked by a person; the app
// never marks them by itself and never changes the programme's official times.

import { GRACE_MIN } from "@/lib/on-time";
import { dueAt, fromAt } from "@/lib/programme-rules";
import { isUuid } from "./ids";
import { istDateKey } from "./time";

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
export function checkTrip(input: { people?: string[]; km?: string; minutes?: string; from?: string }): Check {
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
    value: { people, ownKm: km, ownMinutes: minutes, from },
  };
}

/**
 * Which road the office's own km and minutes were typed for: the programme before it ("start": the first
 * of the day), the place they come from and the place they go to.
 */
export const roadKey = (beforeId: string | null, fromPlaceId: string | null, toPlaceId: string | null) => `${beforeId ?? "start"}/${fromPlaceId ?? "-"}/${toPlaceId ?? "-"}`;

/** Do the typed figures still belong to this road? Typed before 26 Dec 2026 (nothing kept): yes. */
export function sameRoad(typedFor: string | null | undefined, now: string): boolean {
  if (!typedFor) return true;
  const [before, from, to] = typedFor.split("/");
  const [before2, from2, to2] = now.split("/");
  if (to !== "-" && to !== to2) return false;
  return from === "-" ? before === before2 : from === from2;
}

export type TripStep = "left" | "arrived";

export interface MarkState {
  departedAt: Date | null;
  arrivedAt: Date | null;
}

/** Marks count from here: 12 hours before the programme, or before the first flight or train of the trip. */
export const markFrom = (startsAt: Date, legs: readonly { departsAt: Date }[] = []) => new Date(Math.min(startsAt.getTime(), ...legs.map((l) => l.departsAt.getTime())) - MARK_FROM_HOURS * 3_600_000);

/** May "left" and "arrived" stay when a programme gets another time? Not on another day, and not from long before it. */
export function marksFit(marks: { departedAt: Date | null; arrivedAt: Date | null }, was: { startsAt: Date; reachAt: Date | null }, is: { startsAt: Date; reachAt: Date | null }, legs?: readonly { departsAt: Date }[]): boolean {
  if (istDateKey(was.startsAt) !== istDateKey(is.startsAt)) return false;
  const from = markFrom(fromAt(is), legs);
  return [marks.departedAt, marks.arrivedAt].every((x) => !x || x >= from || x < markFrom(fromAt(was), legs));
}

/**
 * Do the marks say that they attended it? They left from there, or arrived and it is over. Never before it
 * starts, and never from a mark of the day it was moved from.
 */
export function wasThere(p: { startsAt: Date; reachAt: Date | null; endsAt: Date; overAt: Date | null; arrivedAt: Date | null; legs?: readonly { departsAt: Date }[] }, now: Date): boolean {
  const from = p.reachAt && p.reachAt < p.startsAt ? p.reachAt : p.startsAt;
  if (now < from) return false;
  return !!p.overAt || (!!p.arrivedAt && p.arrivedAt >= markFrom(from, p.legs) && p.endsAt <= now);
}

/** Somebody who leaves longer than this before the time to leave goes home or to the office first. */
export const FOR_NEXT_MIN = 60;

/** Is "left from there" at `over` also leaving for the next programme? `leave`: when to leave for that one; `window`: minutes before it. */
export function leftForNext(over: Date, next: { leave: Date; endsAt: Date }, now: Date, window = FOR_NEXT_MIN): boolean {
  return over.getTime() >= next.leave.getTime() - window * 60_000 && over <= next.endsAt && now < next.endsAt;
}

/**
 * Where they go on to when they leave `id` at `over`: the first one that began after it and is not over by
 * then. Null inside a sitting that still goes on: they go back to it. The list is in time order.
 */
export function goesOnTo<T extends { id: string; start: Date; officialEnd: Date; fixedEnd?: boolean }>(day: readonly T[], id: string, over: Date): T | null {
  const at = day.findIndex((x) => x.id === id);
  if (at < 0 || day.slice(0, at).some((x) => x.fixedEnd && x.officialEnd > over)) return null;
  return day.slice(at + 1).find((x) => x.officialEnd > over) ?? null;
}

/** What the one button does now: "left", then "arrived", then nothing. */
export const nextStep = (t: MarkState | null): TripStep | null => (!t?.departedAt ? "left" : !t.arrivedAt ? "arrived" : null);

type MarkCheck = { ok: true } | { ok: false; say: "tripTooEarly" | "tripTooLate" | "tripMarkedAlready" | "tripArriveSoon" | "tripNotLive" };

/**
 * May this step be marked now, by a tap? `shown` is the step the page showed, so a repeated or stale tap does
 * nothing the second time.
 */
export function mayMark(shown: TripStep, t: MarkState | null, p: { startsAt: Date; reachAt?: Date | null; endsAt: Date; status: string; legs?: readonly { departsAt: Date }[] }, now: Date): MarkCheck {
  if (p.status === "cancelled" || p.status === "postponed") return { ok: false, say: "tripNotLive" };
  if (now < markFrom(fromAt(p), p.legs)) return { ok: false, say: "tripTooEarly" };
  if (now.getTime() > p.endsAt.getTime() + MARK_UNTIL_HOURS * 3_600_000) return { ok: false, say: "tripTooLate" };
  // Arriving may be marked although nobody marked the leaving; leaving afterwards no more by a tap.
  if (t?.arrivedAt || (shown === "left" && t?.departedAt)) return { ok: false, say: "tripMarkedAlready" };
  if (shown === "arrived" && t?.departedAt && now.getTime() < t.departedAt.getTime() + ARRIVE_AFTER_MIN * 60_000) return { ok: false, say: "tripArriveSoon" };
  return { ok: true };
}

/** A tap so many minutes after the time is asked about: they may have forgotten to mark it (the same grace as "on time"). */
export const ASK_WHEN_MIN = GRACE_MIN;

/**
 * "Left" or "Arrived" tapped late (owner, 26 Dec 2026): when was it? Null when it is not late or cannot be
 * marked by a tap at all. `leaveBy`: when they had to leave; without it the time to be there counts, and
 * "on time" is not offered for leaving.
 */
export function lateMark(step: TripStep, t: MarkState | null, p: { startsAt: Date; reachAt: Date | null; endsAt: Date; status: string; legs?: readonly { departsAt: Date }[] }, leaveBy: Date | null, now: Date): { onTime: Date | null } | null {
  if (!mayMark(step, t, p, now).ok) return null;
  const due = dueAt(p);
  const right = step === "left" ? leaveBy : due;
  if (now.getTime() <= (right ?? due).getTime() + ASK_WHEN_MIN * 60_000) return null;
  const possible = right && right >= markFrom(fromAt(p), p.legs) && !(step === "arrived" && t?.departedAt && t.departedAt > right);
  return { onTime: possible ? right : null };
}

/** A mark so many minutes before its time is asked about: it may be a slip of the finger. */
export const ASK_EARLY_MIN = 60;

/** "Left" or "Arrived" long before the time. Who has left already may arrive early; with a ticket nothing is asked. */
export function earlyMark(step: TripStep, t: MarkState | null, p: { startsAt: Date; reachAt: Date | null; endsAt: Date; status: string; legs?: readonly { departsAt: Date }[] }, leaveBy: Date | null, now: Date): boolean {
  if (p.legs?.length || !mayMark(step, t, p, now).ok) return false;
  const right = step === "left" ? leaveBy : t?.departedAt ? null : dueAt(p);
  return !!right && now.getTime() < right.getTime() - ASK_EARLY_MIN * 60_000;
}

/** Two time spans overlap (end exclusive). */
export const overlaps = (a: { from: Date; to: Date }, b: { from: Date; to: Date }) => a.from < b.to && b.from < a.to;

// ---- Long trips: flight, train, car or bus legs (the trip page) ----

export const LEG_MODES = ["flight", "train", "car", "bus", "other"] as const;
export type LegMode = (typeof LEG_MODES)[number];
export const isLegMode = (v: string): v is LegMode => (LEG_MODES as readonly string[]).includes(v);
/** Legs of one trip, at most (the database checks positions 1 to 20). */
export const MAX_LEGS = 20;
/** One leg lasts at most this long. */
export const LEG_MAX_HOURS = 72;
/** A leg leaves at most this many days before the programme starts or after it ends. */
export const LEG_WINDOW_DAYS = 4;

export interface LegValue {
  mode: LegMode;
  fromText: string;
  toText: string;
  departsAt: Date;
  arrivesAt: Date;
  carrier: string | null;
  ticket: string | null;
  pickupPersonId: string | null;
  pickupName: string | null;
  pickupPhone: string | null;
  note: string | null;
}

type LegSay = "invalid" | "legFromMissing" | "legToMissing" | "legTimesMissing" | "legTimesOrder" | "legTooLong" | "legFarFromProgramme" | "phoneInvalid";
type LegCheck = { ok: true; value: LegValue } | { ok: false; say: LegSay; fields?: string[] };

const line = (v: string | undefined, max: number) => (v ?? "").trim().replace(/\s+/g, " ").slice(0, max);
const isPhoneText = (v: string) => /^[0-9+\-() ]+$/.test(v) && (v.match(/\d/g)?.length ?? 0) >= 6 && (v.match(/\d/g)?.length ?? 0) <= 15;

/**
 * Reads the leg form. Times are already parsed (IST → UTC) by the caller; null = missing or not a
 * real time. `programme` bounds when a leg may be.
 */
export function checkLeg(
  input: { mode?: string; from?: string; to?: string; carrier?: string; ticket?: string; pickupPerson?: string; pickupName?: string; pickupPhone?: string; note?: string },
  departsAt: Date | null,
  arrivesAt: Date | null,
  programme: { startsAt: Date; endsAt: Date },
): LegCheck {
  const mode = (input.mode ?? "") as LegMode;
  if (!LEG_MODES.includes(mode)) return { ok: false, say: "invalid", fields: ["mode"] };
  const fromText = line(input.from, 120);
  if (!fromText) return { ok: false, say: "legFromMissing", fields: ["from"] };
  const toText = line(input.to, 120);
  if (!toText) return { ok: false, say: "legToMissing", fields: ["to"] };
  if (!departsAt || !arrivesAt) return { ok: false, say: "legTimesMissing", fields: [!departsAt ? "departs" : "arrives"] };
  if (arrivesAt <= departsAt) return { ok: false, say: "legTimesOrder", fields: ["arrives"] };
  if (arrivesAt.getTime() - departsAt.getTime() > LEG_MAX_HOURS * 3_600_000) return { ok: false, say: "legTooLong", fields: ["arrives"] };
  const day = 86_400_000;
  if (departsAt.getTime() < programme.startsAt.getTime() - LEG_WINDOW_DAYS * day || departsAt.getTime() > programme.endsAt.getTime() + LEG_WINDOW_DAYS * day)
    return { ok: false, say: "legFarFromProgramme", fields: ["departs"] };
  const pickupPerson = (input.pickupPerson ?? "").trim();
  if (pickupPerson && !isUuid(pickupPerson)) return { ok: false, say: "invalid" };
  const pickupPhone = line(input.pickupPhone, 40);
  if (pickupPhone && !isPhoneText(pickupPhone)) return { ok: false, say: "phoneInvalid", fields: ["pickupPhone"] };
  return {
    ok: true,
    value: {
      mode,
      fromText,
      toText,
      departsAt,
      arrivesAt,
      carrier: line(input.carrier, 80) || null,
      ticket: line(input.ticket, 60) || null,
      // A person from the list, or a name (and phone) typed for somebody else.
      pickupPersonId: pickupPerson || null,
      pickupName: pickupPerson ? null : line(input.pickupName, 120) || null,
      pickupPhone: pickupPerson ? null : pickupPhone || null,
      note: (input.note ?? "").trim().slice(0, 500) || null,
    },
  };
}

/** The first free position for a new leg, or null when the trip is full. */
export function freePosition(taken: number[]): number | null {
  for (let p = 1; p <= MAX_LEGS; p++) if (!taken.includes(p)) return p;
  return null;
}

export interface LegTimes {
  mode: string;
  departsAt: Date;
  arrivesAt: Date;
  /** Minutes to leave before it goes (the road to the station and the time there), and until they are at the place after it. */
  before?: number;
  after?: number;
}

/**
 * The legs of a programme's trip as the clash check sees them: the legs that leave before it
 * starts take the member there (one journey from the programme before, if any); the legs that
 * leave after it ends bring them back (a journey from it). Legs during it count for neither.
 */
export function legJourneys(p: { id: string; startsAt: Date; endsAt: Date }, previousId: string | null, legs: LegTimes[]) {
  const out: { id: string; fromProgrammeId: string | null; toProgrammeId: string | null; departAt: Date; arriveAt: Date; travelMinutes: number; byRoad: boolean }[] = [];
  const make = (id: string, from: string | null, to: string | null, part: LegTimes[]) => {
    if (!part.length) return;
    const departAt = new Date(Math.min(...part.map((l) => l.departsAt.getTime() - (l.before ?? 0) * 60_000)));
    const arriveAt = new Date(Math.max(...part.map((l) => l.arrivesAt.getTime() + (l.after ?? 0) * 60_000)));
    out.push({ id, fromProgrammeId: from, toProgrammeId: to, departAt, arriveAt, travelMinutes: Math.round((arriveAt.getTime() - departAt.getTime()) / 60_000), byRoad: part.every((l) => l.mode === "car" || l.mode === "bus") });
  };
  make(`legs-to:${p.id}`, previousId, p.id, legs.filter((l) => l.departsAt < p.startsAt));
  make(`legs-back:${p.id}`, p.id, null, legs.filter((l) => l.departsAt >= p.endsAt));
  return out;
}
