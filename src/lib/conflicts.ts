// Conflict engine (master plan §8). Pure functions, no database access, so it is easy to test.
//
// For one executive and one day it looks at programmes in time order and, for each pair of
// consecutive programmes, compares the time available with the travel time plus a buffer:
//
//   previous end (expected end if running over) + travel + buffer  must be ≤  next start
//
// The engine only reports. It never changes official times: a person decides.

import { formatDuration as dur } from "./time";

export type PlanStatus =
  | "DRAFT"
  | "PLANNED"
  | "CONFIRMED"
  | "EN_ROUTE"
  | "ONGOING"
  | "COMPLETED"
  | "CANCELLED"
  | "POSTPONED";

export interface PlanProgramme {
  id: string;
  title: string;
  start: Date;
  officialEnd: Date;
  expectedEnd: Date | null;
  venueId: string | null;
  venueName: string | null;
  status: PlanStatus;
}

export interface PlanJourney {
  id: string;
  fromProgrammeId: string | null;
  toProgrammeId: string | null;
  departAt: Date;
  arriveAt: Date;
  /** Door-to-door travel time in minutes. */
  travelMinutes: number;
}

export type IssueKind =
  | "OVERLAP"
  | "IMPOSSIBLE_TRAVEL"
  | "TIGHT_BUFFER"
  | "NO_TRAVEL_PLAN"
  | "MISSING_VENUE"
  | "LATE_ARRIVAL"
  | "EARLY_DEPARTURE";

export type Severity = "critical" | "warning";

export interface Issue {
  kind: IssueKind;
  severity: Severity;
  programmeIds: string[];
  message: string;
  suggestion?: string;
}

export type GapStatus = "ok" | "tight" | "conflict" | "unknown";

export interface Gap {
  fromId: string;
  toId: string;
  /** Minutes between previous (expected) end and next start. Negative = overlap. */
  availableMinutes: number;
  travelMinutes: number | null;
  bufferMinutes: number;
  /** available − travel − buffer. Negative means the buffer (or more) is lost. */
  slackMinutes: number | null;
  status: GapStatus;
  /** Latest time to leave the previous venue and still keep the buffer. */
  latestDeparture: Date | null;
  journeyId: string | null;
}

export interface DayAnalysis {
  programmes: PlanProgramme[];
  gaps: Gap[];
  issues: Issue[];
  criticalCount: number;
  warningCount: number;
}

const MS_MIN = 60_000;
const minutes = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / MS_MIN);

/** Programmes that still need to happen are planned around; cancelled/postponed ones are ignored. */
export function isActive(p: Pick<PlanProgramme, "status">) {
  return p.status !== "CANCELLED" && p.status !== "POSTPONED";
}

export function effectiveEnd(p: Pick<PlanProgramme, "officialEnd" | "expectedEnd">): Date {
  return p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd;
}

function hhmm(d: Date) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

export function analyseDay(all: PlanProgramme[], journeys: PlanJourney[], bufferMinutes: number): DayAnalysis {
  const programmes = all.filter(isActive).sort((a, b) => a.start.getTime() - b.start.getTime());
  const issues: Issue[] = [];
  const gaps: Gap[] = [];

  for (const p of programmes) {
    if (!p.venueId) {
      issues.push({
        kind: "MISSING_VENUE",
        severity: "warning",
        programmeIds: [p.id],
        message: `“${p.title}” has no venue, so travel to and from it cannot be checked.`,
        suggestion: "Add a venue to the programme.",
      });
    }
  }

  for (let i = 0; i < programmes.length - 1; i++) {
    const a = programmes[i];
    const b = programmes[i + 1];
    const aEnd = effectiveEnd(a);
    const available = minutes(aEnd, b.start);
    const journey = journeys.find((j) => j.fromProgrammeId === a.id && j.toProgrammeId === b.id) ?? null;
    const sameVenue = a.venueId !== null && a.venueId === b.venueId;
    const travel = journey ? journey.travelMinutes : sameVenue ? 0 : null;

    let status: GapStatus = "ok";
    let slack: number | null = null;
    let latestDeparture: Date | null = null;

    if (available < 0) {
      status = "conflict";
      issues.push({
        kind: "OVERLAP",
        severity: "critical",
        programmeIds: [a.id, b.id],
        message: `“${a.title}” ends at ${hhmm(aEnd)} but “${b.title}” starts at ${hhmm(b.start)}: they overlap by ${dur(-available)}.`,
        suggestion: "Ask the organisers to shorten or move one programme.",
      });
    }

    if (travel === null) {
      if (status === "ok") status = "unknown";
      if (available >= 0) {
        issues.push({
          kind: "NO_TRAVEL_PLAN",
          severity: "warning",
          programmeIds: [a.id, b.id],
          message: `No travel planned from “${a.title}” to “${b.title}” (${dur(available)} between them).`,
          suggestion: "Plan the journey so travel time can be checked.",
        });
      }
    } else {
      slack = available - travel - bufferMinutes;
      latestDeparture = new Date(b.start.getTime() - (travel + bufferMinutes) * MS_MIN);
      if (available >= 0 && available - travel < 0) {
        status = "conflict";
        issues.push({
          kind: "IMPOSSIBLE_TRAVEL",
          severity: "critical",
          programmeIds: [a.id, b.id],
          message: `Travel to “${b.title}” needs ${dur(travel)} but there is only ${dur(available)}. The executive would arrive about ${dur(travel - available)} late.`,
          suggestion: `Leave “${a.title}” by ${hhmm(latestDeparture)}, or ask to move “${b.title}”.`,
        });
      } else if (available >= 0 && slack < 0) {
        status = status === "conflict" ? status : "tight";
        issues.push({
          kind: "TIGHT_BUFFER",
          severity: "warning",
          programmeIds: [a.id, b.id],
          message:
            available === travel
              ? `No spare time before “${b.title}” (buffer is ${dur(bufferMinutes)}).`
              : `Only ${dur(available - travel)} spare before “${b.title}” (buffer is ${dur(bufferMinutes)}).`,
          suggestion: `Leave “${a.title}” by ${hhmm(latestDeparture)} to keep the buffer.`,
        });
      }
    }

    if (journey) {
      if (journey.departAt < aEnd && available >= 0) {
        issues.push({
          kind: "EARLY_DEPARTURE",
          severity: "warning",
          programmeIds: [a.id, b.id],
          message: `The journey leaves at ${hhmm(journey.departAt)}, before “${a.title}” ends (${hhmm(aEnd)}).`,
          suggestion: "Check the departure time or the programme end time.",
        });
      }
      const mustArriveBy = new Date(b.start.getTime() - bufferMinutes * MS_MIN);
      if (journey.arriveAt > mustArriveBy && status !== "conflict") {
        issues.push({
          kind: "LATE_ARRIVAL",
          severity: journey.arriveAt > b.start ? "critical" : "warning",
          programmeIds: [a.id, b.id],
          message: `Planned arrival ${hhmm(journey.arriveAt)} is after ${hhmm(mustArriveBy)} (start ${hhmm(b.start)} minus ${dur(bufferMinutes)} buffer).`,
          suggestion: "Leave earlier or change the travel plan.",
        });
        if (journey.arriveAt > b.start) status = "conflict";
        else if (status === "ok") status = "tight";
      }
    }

    gaps.push({
      fromId: a.id,
      toId: b.id,
      availableMinutes: available,
      travelMinutes: travel,
      bufferMinutes,
      slackMinutes: slack,
      status,
      latestDeparture,
      journeyId: journey?.id ?? null,
    });
  }

  return {
    programmes,
    gaps,
    issues,
    criticalCount: issues.filter((i) => i.severity === "critical").length,
    warningCount: issues.filter((i) => i.severity === "warning").length,
  };
}

/** Travel minutes for a journey: sum of its segments, or planned departure → arrival. */
export function journeyTravelMinutes(j: {
  plannedDeparture: Date;
  plannedArrival: Date;
  segments?: { departAt: Date; arriveAt: Date }[];
}): number {
  if (j.segments && j.segments.length > 0) {
    const first = j.segments.reduce((m, s) => (s.departAt < m ? s.departAt : m), j.segments[0].departAt);
    const last = j.segments.reduce((m, s) => (s.arriveAt > m ? s.arriveAt : m), j.segments[0].arriveAt);
    return Math.max(0, minutes(first, last));
  }
  return Math.max(0, minutes(j.plannedDeparture, j.plannedArrival));
}
