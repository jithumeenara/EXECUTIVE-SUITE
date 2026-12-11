import type { ProgrammeStatusValue } from "@/lib/labels";

// "Where is the executive now?" for the dashboard, worked out from what people marked in the app
// (programme status, journey Departed / Arrived), not from live location: the basic version has no
// GPS. The most recent mark wins; with nothing marked, the clock says where they should be.

export interface WhereProgramme {
  id: string;
  title: string;
  start: Date;
  officialEnd: Date;
  expectedEnd: Date | null;
  venueName: string | null;
  status: ProgrammeStatusValue;
  /** When the current status was set (latest status event); null when not known. */
  markedAt: Date | null;
}

export interface WhereJourney {
  id: string;
  origin: string;
  destination: string;
  toProgrammeId: string | null;
  plannedArrival: Date;
  actualDeparture: Date | null;
  actualArrival: Date | null;
}

export type WhereNow =
  /** Marked started (Ongoing). `overdue`: the expected end passed a while ago and nobody marked it completed. */
  | { kind: "at"; programmeId: string; title: string; venue: string | null; since: Date | null; until: Date; overdue: boolean }
  /** Left for somewhere: a journey marked Departed, or a programme marked En route. `overdue`: well past the expected arrival. */
  | { kind: "travelling"; to: string; programmeId: string | null; since: Date | null; expectedArrival: Date | null; journeyId: string | null; overdue: boolean }
  /** Reached the destination of a journey. */
  | { kind: "arrived"; place: string; at: Date; programmeId: string | null; journeyId: string }
  /** The last programme was marked completed. */
  | { kind: "finished"; programmeId: string; title: string; venue: string | null; at: Date | null }
  /** Nothing marked, but the schedule says a programme is on now. */
  | { kind: "scheduled"; programmeId: string; title: string; venue: string | null; until: Date; last: Exclude<WhereNow, { kind: "scheduled" | "none" }> | null }
  /** Nothing marked and nothing on right now. */
  | { kind: "none" };

/** A programme still showing Ongoing this long after its expected end is flagged. */
export const OVERDUE_AFTER_MIN = 30;

const end = (p: WhereProgramme) => (p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd);

type Signal = { at: number; where: Exclude<WhereNow, { kind: "scheduled" | "none" }> };

const OFF = new Set<ProgrammeStatusValue>(["CANCELLED", "POSTPONED", "DRAFT"]);

export function whereNow(programmes: WhereProgramme[], journeys: WhereJourney[], now: Date): WhereNow {
  const signals: Signal[] = [];
  const overdue = (t: Date) => now.getTime() - t.getTime() > OVERDUE_AFTER_MIN * 60_000;
  // A programme mark counts at the time it describes, never later than the programme's end: recording
  // in the evening that the morning meeting took place must not hide what is on now.
  const markTime = (p: WhereProgramme, fallback: Date) => Math.min((p.markedAt ?? fallback).getTime(), end(p).getTime());

  for (const p of programmes) {
    if (p.status === "ONGOING") {
      const until = end(p);
      signals.push({ at: markTime(p, p.start), where: { kind: "at", programmeId: p.id, title: p.title, venue: p.venueName, since: p.markedAt, until, overdue: overdue(until) } });
    } else if (p.status === "EN_ROUTE") {
      signals.push({ at: markTime(p, p.start), where: { kind: "travelling", to: p.venueName ?? p.title, programmeId: p.id, since: p.markedAt, expectedArrival: null, journeyId: null, overdue: false } });
    } else if (p.status === "COMPLETED") {
      signals.push({ at: markTime(p, end(p)), where: { kind: "finished", programmeId: p.id, title: p.title, venue: p.venueName, at: p.markedAt && p.markedAt <= end(p) ? p.markedAt : null } });
    }
  }
  for (const j of journeys) {
    if (j.actualArrival && j.actualArrival <= now) {
      signals.push({ at: j.actualArrival.getTime(), where: { kind: "arrived", place: j.destination, at: j.actualArrival, programmeId: j.toProgrammeId, journeyId: j.id } });
    } else if (j.actualDeparture && j.actualDeparture <= now) {
      // A cancelled or postponed programme is not where they are going (and its contacts do not show).
      const target = programmes.find((p) => p.id === j.toProgrammeId && !OFF.has(p.status));
      signals.push({ at: j.actualDeparture.getTime(), where: { kind: "travelling", to: j.destination, programmeId: target?.id ?? null, since: j.actualDeparture, expectedArrival: j.plannedArrival, journeyId: j.id, overdue: overdue(j.plannedArrival) } });
    }
  }
  // Nothing in the future counts (a mark is never later than now, but be safe with clocks).
  const latest = signals.filter((s) => s.at <= now.getTime()).sort((a, b) => b.at - a.at)[0];
  const on = programmes.find((p) => (p.status === "PLANNED" || p.status === "CONFIRMED") && p.start <= now && end(p) > now);
  if (on) {
    const w = latest?.where;
    // A programme is on now and nobody marked it: say where they should be, with the last mark below,
    // unless the last mark already says they are busy with something current (travelling, or at a
    // programme that has not run long past its end).
    const busy = w && ((w.kind === "travelling" && !w.overdue) || (w.kind === "at" && !w.overdue));
    if (!busy) {
      return { kind: "scheduled", programmeId: on.id, title: on.title, venue: on.venueName, until: end(on), last: w ?? null };
    }
  }
  return latest ? latest.where : { kind: "none" };
}

/** The next programme still to come today (not the one they are at). */
export function nextProgramme(programmes: WhereProgramme[], now: Date, exceptId?: string | null): WhereProgramme | null {
  return programmes.find((p) => p.id !== exceptId && p.start > now && (p.status === "PLANNED" || p.status === "CONFIRMED" || p.status === "EN_ROUTE")) ?? null;
}
