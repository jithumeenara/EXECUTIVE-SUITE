import { createHash } from "node:crypto";
import type { PlanStatus } from "./conflicts";

// "Confirm this day" (pure). The office looks through a day and confirms it; what it then consisted of
// is kept as one fingerprint, so a later change shows as "changed after it was confirmed".

/** From this hour (IST) Today asks about tomorrow. */
export const CONFIRM_FROM_HOUR = 16;

export interface ConfirmProgramme {
  id: string;
  title: string;
  officialStart: Date;
  officialEnd: Date;
  venueId: string | null;
  /** The place itself: corrected on the map or by name, the travel is another one. */
  venue: { name: string; address: string | null; latitude: number | null; longitude: number | null } | null;
  status: PlanStatus;
  breakAfter: { minutes: number; place: string | null } | null;
}

export interface ConfirmJourney {
  id: string;
  origin: string;
  destination: string;
  fromProgrammeId: string | null;
  toProgrammeId: string | null;
  plannedDeparture: Date;
  plannedArrival: Date;
  segments: { mode: string; fromPlace: string; toPlace: string; departAt: Date; arriveAt: Date; reference: string | null; driverId: string | null; driverName: string | null; vehicleNumber: string | null; pickupPoint: string | null }[];
}

export interface ConfirmInput {
  programmes: ConfirmProgramme[];
  journeys: ConfirmJourney[];
  /** Travel between two programmes; only what the office typed counts, an estimate may change by itself. */
  estimates: Record<string, { source: string; minutes: number }>;
}

/** Not on the schedule (yet, or any more). */
const OFF: readonly PlanStatus[] = ["DRAFT", "CANCELLED", "POSTPONED"];
export const onSchedule = (p: { status: PlanStatus }) => !OFF.includes(p.status);

/**
 * What the office confirms: the programmes on the schedule (title, time, place, tea break), the trips
 * with their drivers, the office's own travel times and who goes along. Null when there is nothing.
 * Marking what happened (started, completed, running over, driver arrived) is not a change of the plan.
 */
export function dayFingerprint(day: ConfirmInput, people: string): string | null {
  const on = day.programmes.filter(onSchedule);
  if (on.length === 0 && day.journeys.length === 0) return null;
  const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);
  const parts = [
    "v1",
    [...on].sort(byId).map((p) => [p.id, p.title, p.officialStart, p.officialEnd, p.venueId, p.venue && [p.venue.name, p.venue.address, p.venue.latitude, p.venue.longitude], p.breakAfter && [p.breakAfter.minutes, p.breakAfter.place]]),
    [...day.journeys].sort(byId).map((j) => [
      j.id, j.origin, j.destination, j.fromProgrammeId, j.toProgrammeId, j.plannedDeparture, j.plannedArrival,
      j.segments.map((s) => [s.mode, s.fromPlace, s.toPlace, s.departAt, s.arriveAt, s.reference, s.driverId, s.driverName, s.vehicleNumber, s.pickupPoint]),
    ]),
    Object.entries(day.estimates).filter(([, e]) => e.source === "own").map(([k, e]) => [k, e.minutes]).sort(),
    people,
  ];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

export type ConfirmState = "open" | "confirmed" | "changed";

/** `now` is null when nothing is left on a day that was confirmed: that is a change too. */
export const confirmState = (stored: string | null, now: string | null): ConfirmState => (stored === null ? "open" : stored === now ? "confirmed" : "changed");

/**
 * The part of a day everybody sees: programmes in `open` (not private), trips whose linked programmes
 * are all open, and the office's own travel times between two open programmes.
 */
export function openDay(day: ConfirmInput, open: ReadonlySet<string>): ConfirmInput {
  const seen = (id: string | null) => id === null || open.has(id);
  return {
    programmes: day.programmes.filter((p) => open.has(p.id)),
    journeys: day.journeys.filter((j) => seen(j.fromProgrammeId) && seen(j.toProgrammeId)),
    estimates: Object.fromEntries(Object.entries(day.estimates).filter(([k]) => k.split(">").every((id) => open.has(id)))),
  };
}

/**
 * One fingerprint for everybody, made from the whole day whoever looks: the open part (what a person
 * not given a private programme confirms) and the whole day. Stored shortened as "open:whole" (31 + 1 + 32
 * characters, the column holds 64): still far too many to meet by chance.
 */
export function confirmParts(day: ConfirmInput, open: ReadonlySet<string>, people: string) {
  const openPart = dayFingerprint(openDay(day, open), people);
  const whole = dayFingerprint(day, people);
  return { open: openPart, whole, stored: `${openPart?.slice(0, 31) ?? ""}:${whole?.slice(0, 32) ?? ""}` };
}

/** `whole`: this person sees every private programme of the day whole. A row stored before (no ":") was the whole day, all open. */
export function confirmStateFor(stored: string | null, now: { open: string | null; whole: string | null }, whole: boolean): ConfirmState {
  if (stored === null) return "open";
  if (!stored.includes(":")) return confirmState(stored, whole ? now.whole : now.open);
  const [o, w] = stored.split(":");
  return whole ? confirmState(w || null, now.whole?.slice(0, 32) ?? null) : confirmState(o || null, now.open?.slice(0, 31) ?? null);
}

/**
 * What a confirmation stores. Somebody who sees the whole day confirms both parts; somebody who does not
 * see a private programme confirms the open part only and keeps what was confirmed of the whole day
 * before (none: the Admin is still asked).
 */
export function storedAfter(old: string | null, parts: { open: string | null; stored: string }, whole: boolean): string {
  if (whole) return parts.stored;
  const before = old === null ? "" : old.includes(":") ? old.split(":")[1] : old.slice(0, 32);
  return `${parts.open?.slice(0, 31) ?? ""}:${before}`;
}
