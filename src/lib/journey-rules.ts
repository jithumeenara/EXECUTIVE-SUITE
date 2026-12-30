// A flight or train on the day (owner, 26 Dec 2026): the road to the station before it and from the other
// one after it, what is still missing about the vehicle there, and what may be marked. Pure.
import { stationOf } from "./stations";
import { haversineKm, type Point } from "./travel-estimate";

const MIN = 60_000;
export const RAIL_AIR = ["flight", "train"] as const;
export const byRailOrAir = (mode: string) => mode === "flight" || mode === "train";

/** Minutes to be at the station or airport before it leaves, unless Settings say otherwise. */
export const AT_STATION = { flight: 120, train: 30 } as const;
/** Minutes from landing until they are in the car. */
export const OUT_OF_STATION = { flight: 30, train: 10 } as const;
export interface StationTimes {
  flight: number;
  train: number;
}
export const atStation = (mode: string, set: StationTimes = AT_STATION) => (mode === "flight" ? set.flight : mode === "train" ? set.train : 0);
export const outOf = (mode: string) => (mode === "flight" ? OUT_OF_STATION.flight : mode === "train" ? OUT_OF_STATION.train : 0);

type Spot = { latitude: number | null; longitude: number | null } | null | undefined;
export interface LegEnds {
  mode: string;
  fromText: string;
  toText: string;
  fromPlace?: Spot;
  toPlace?: Spot;
}
const point = (p: Spot): Point | null => (p && p.latitude !== null && p.longitude !== null ? { latitude: p.latitude, longitude: p.longitude } : null);
/** Where it leaves from, and where it arrives: the place given, else the known station of that name. */
export const legFrom = (l: LegEnds) => point(l.fromPlace) ?? stationOf(l.fromText, l.mode)?.at ?? null;
export const legTo = (l: LegEnds) => point(l.toPlace) ?? stationOf(l.toText, l.mode)?.at ?? null;

/** When to leave for the station; without the road, when to be there is all that is known. */
export const leaveForStation = (l: { mode: string; departsAt: Date }, road: number | null, set?: StationTimes) => (road === null ? null : new Date(l.departsAt.getTime() - (atStation(l.mode, set) + road) * MIN));
export const beAtStation = (l: { mode: string; departsAt: Date }, set?: StationTimes) => new Date(l.departsAt.getTime() - atStation(l.mode, set) * MIN);
/** When they can be at the place after it arrives. */
export const reachAfter = (l: { mode: string; arrivesAt: Date }, road: number) => new Date(l.arrivesAt.getTime() + (outOf(l.mode) + road) * MIN);

// ---- The vehicle at the other end ----

export const RIDE_BY = ["organisers", "office", "us"] as const;
export type RideBy = (typeof RIDE_BY)[number];
export const isRideBy = (v: unknown): v is RideBy => typeof v === "string" && (RIDE_BY as readonly string[]).includes(v);
export const RIDE_STATES = ["none", "asked", "ready", "no"] as const;
export type RideState = (typeof RIDE_STATES)[number];
export const isRideState = (v: unknown): v is RideState => typeof v === "string" && (RIDE_STATES as readonly string[]).includes(v);

/**
 * How far the vehicle there is. A driver's name is what makes it arranged: somebody has said who comes.
 * "no": they need none (they walk, or a taxi).
 */
export function rideState(r: { state: string; driver: string | null; by: string | null }): RideState {
  if (r.state === "no") return "no";
  if (r.driver) return "ready";
  return r.state === "asked" || r.by ? "asked" : "none";
}

// ---- Marks on one flight or train ----

export type LegStep = "boarded" | "landed";
interface LegMarks {
  mode: string;
  departsAt: Date;
  arrivesAt: Date;
  boardedAt: Date | null;
  landedAt: Date | null;
  cancelledAt: Date | null;
}
/** "Got on" counts from so long before it leaves (owner, 30 Dec 2026: not hours before). */
const boardFrom = (l: LegMarks) => l.departsAt.getTime() - (l.mode === "flight" ? 60 : 45) * MIN;
/** "Landed" counts from a little before the time, and never before it has left. */
const landFrom = (l: LegMarks) => {
  const [early, least] = l.mode === "flight" ? [45, 20] : [15, 5];
  return Math.min(Math.max(l.arrivesAt.getTime() - early * MIN, l.departsAt.getTime() + least * MIN), l.arrivesAt.getTime());
};
export const LEG_MARK_HOURS = 24;

/** The one thing to mark now, or null. */
export function legStep(l: LegMarks, now: Date): LegStep | null {
  if (l.cancelledAt || l.landedAt || now.getTime() > l.arrivesAt.getTime() + LEG_MARK_HOURS * 60 * MIN) return null;
  if (now.getTime() >= landFrom(l)) return "landed";
  return !l.boardedAt && now.getTime() >= boardFrom(l) ? "boarded" : null;
}
/** May this step be marked now? The same rule for the page, Telegram and a repeated tap. */
export function mayMarkLeg(step: LegStep, l: LegMarks, now: Date): { ok: true } | { ok: false; say: "legGone" | "legTooEarly" | "tripMarkedAlready" | "tripTooLate" } {
  if (l.cancelledAt) return { ok: false, say: "legGone" };
  if (l.landedAt || (step === "boarded" && l.boardedAt)) return { ok: false, say: "tripMarkedAlready" };
  if (now.getTime() > l.arrivesAt.getTime() + LEG_MARK_HOURS * 60 * MIN) return { ok: false, say: "tripTooLate" };
  const from = step === "boarded" ? boardFrom(l) : landFrom(l);
  return now.getTime() < from ? { ok: false, say: "legTooEarly" } : { ok: true };
}

/** What is said of it on the day: never "landed" or "on the way" only because the clock says so. */
export type LegState = "ahead" | "on" | "unsaid" | "flying" | "due" | "landed" | "off";
export function legNow(l: LegMarks, now: Date): LegState {
  if (l.cancelledAt) return "off";
  if (l.landedAt) return "landed";
  if (now < l.departsAt) return l.boardedAt ? "on" : "ahead";
  return now >= l.arrivesAt ? "due" : l.boardedAt ? "flying" : "unsaid";
}

/** So long between two of them at the most, for the second to be a change on the way. */
const CHANGE_HOURS = 6;
/**
 * Is `next` a change on the way of `l`? Only when it leaves soon from where `l` arrived, with no programme between:
 * the flight home in the evening is a journey of its own, with its own road to the airport and its own messages.
 */
export function goesOnWith(l: LegEnds & { arrivesAt: Date }, next: LegEnds & { departsAt: Date }, programmes: readonly { startsAt: Date; endsAt: Date }[]): boolean {
  const wait = next.departsAt.getTime() - l.arrivesAt.getTime();
  if (wait < 0 || wait > CHANGE_HOURS * 60 * MIN) return false;
  const [a, b] = [legTo(l), legFrom(next)];
  const same = a && b ? haversineKm(a, b) <= 5 : l.toText.trim().toLowerCase() === next.fromText.trim().toLowerCase();
  return same && !programmes.some((p) => p.startsAt < next.departsAt && p.endsAt > l.arrivesAt);
}

/** A new time given once: the end moves with the start unless it was given too. Null when it cannot be right. */
export function newTimes(l: { departsAt: Date; arrivesAt: Date }, departs: Date | null, arrives: Date | null): { departsAt: Date; arrivesAt: Date } | null {
  const departsAt = departs ?? l.departsAt;
  const arrivesAt = arrives ?? new Date(departsAt.getTime() + (l.arrivesAt.getTime() - l.departsAt.getTime()));
  const far = 3 * 86_400_000;
  if (arrivesAt <= departsAt || arrivesAt.getTime() - departsAt.getTime() > 72 * 3_600_000) return null;
  return Math.abs(departsAt.getTime() - l.departsAt.getTime()) > far || Math.abs(arrivesAt.getTime() - l.arrivesAt.getTime()) > far ? null : { departsAt, arrivesAt };
}

// ---- Which programme it hangs on ----

/**
 * The programme a flight or train belongs to when its own one is gone: the first that starts after it
 * lands, else the last that ended before it left, both within four days. Null: it stands on its own.
 */
export function programmeFor(l: { departsAt: Date; arrivesAt: Date }, live: readonly { id: string; startsAt: Date; endsAt: Date }[]): string | null {
  const reach = 4 * 86_400_000;
  const next = live.filter((p) => p.startsAt >= l.arrivesAt && p.startsAt.getTime() - l.arrivesAt.getTime() <= reach).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
  const last = live.filter((p) => p.endsAt <= l.departsAt && l.departsAt.getTime() - p.endsAt.getTime() <= reach).sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime())[0];
  // The nearer of the two: a flight home the evening after a sitting is not "for" next week's opening.
  if (next && last) return next.startsAt.getTime() - l.arrivesAt.getTime() <= l.departsAt.getTime() - last.endsAt.getTime() ? next.id : last.id;
  return next?.id ?? last?.id ?? null;
}

// ---- Nights ----

export interface NightLeg {
  departsAt: Date;
  arrivesAt: Date;
  /** The state it arrives in; null when that is not known. */
  to: string | null;
}
/** So long after landing, or after the last programme in that state, a ticket still says where the nights are (a weekend fits). */
const NIGHTS_DAYS = 4;

/**
 * Where a night is spent as far as the tickets say: on the way, or in the state of the last landing.
 * `end`: 04:00 of the next morning. `seen`: the state of the latest programme before then, and when.
 */
export function nightFrom(legs: readonly NightLeg[], start: Date, end: Date, seen: { at: Date; state: string | null } | null): { on: "way" } | { on: "state"; state: string } | null {
  if (legs.some((l) => l.departsAt < end && l.arrivesAt >= end && l.departsAt >= new Date(start.getTime() - 2 * 86_400_000))) return { on: "way" };
  const last = legs.filter((l) => l.arrivesAt < end).sort((a, b) => b.arrivesAt.getTime() - a.arrivesAt.getTime())[0];
  if (!last?.to) return null;
  // They have been seen somewhere else since: another way was taken that nobody entered.
  if (seen && seen.at > last.arrivesAt && seen.state !== null && seen.state !== last.to) return null;
  const known = seen && seen.state === last.to && seen.at > last.arrivesAt ? seen.at : last.arrivesAt;
  return end.getTime() - known.getTime() > NIGHTS_DAYS * 86_400_000 ? null : { on: "state", state: last.to };
}
