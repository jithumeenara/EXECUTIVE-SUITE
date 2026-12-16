// Conflict engine (master plan §8). Pure functions, no database access, so it is easy to test.
//
// For one executive and one day it looks at programmes in time order and, for each pair of
// consecutive programmes, compares the time available with the travel time plus a buffer:
//
//   previous end (expected end if running over) + travel + buffer  must be ≤  next start
//
// It then carries delays forward through the day (delay propagation): if a programme runs over,
// or travel takes longer than the gap, every later programme gets an expected start ("late by N").
//
// The engine only reports. It never changes official times: a person decides.

import { formatDuration as dur } from "./time";
import type { TravelEstimate } from "./travel-estimate";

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
  | "EARLY_DEPARTURE"
  | "KNOCK_ON_DELAY";

export type Severity = "critical" | "warning";

/**
 * The numbers behind an issue, so screens can word it in either language (src/lib/issue-text.ts).
 * a = the earlier programme's title, b = the later one's; times are instants, durations minutes.
 */
export interface IssueFacts {
  a?: string;
  b?: string;
  /** Minutes: travel, time between the two, minutes late, buffer, spare time, overlap. */
  travel?: number;
  available?: number;
  late?: number;
  buffer?: number;
  spare?: number;
  overlap?: number;
  /** Times. */
  leaveBy?: Date | null;
  aEnd?: Date;
  bStart?: Date;
  depart?: Date;
  arrive?: Date;
  arriveBy?: Date;
  expected?: Date;
  /** Travel time is an estimate (no journey planned yet). */
  estimate?: boolean;
  /** Even leaving when the earlier programme starts is too late: only moving the later one helps. */
  moveOnly?: boolean;
}

export interface Issue {
  kind: IssueKind;
  severity: Severity;
  programmeIds: string[];
  /** English text for logs, form errors and the API; screens use issueText(issue, locale). */
  message: string;
  suggestion?: string;
  facts: IssueFacts;
}

/**
 * When to leave for the next programme: the earlier of the planned journey's departure and the
 * travel estimate's latest departure. On a clash the estimate is no help (it falls before the
 * previous programme ends), so only the planned departure counts. Null when neither is known.
 */
export function leaveBy(plannedDeparture: Date | null | undefined, gap: Pick<Gap, "status" | "travelMinutes" | "latestDeparture"> | undefined): Date | null {
  const estimate = gap && gap.status !== "conflict" && gap.travelMinutes ? gap.latestDeparture : null;
  if (plannedDeparture && estimate) return estimate < plannedDeparture ? estimate : plannedDeparture;
  return plannedDeparture ?? estimate ?? null;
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
  /** When to leave, as every screen and message shows it: see leaveBy(). Null on a clash with no planned leg. */
  leaveBy: Date | null;
  journeyId: string | null;
  /** Set when travelMinutes is an estimate because no journey is planned yet. */
  estimate: TravelEstimate | null;
}

/** Expected times once earlier delays are carried forward. Official times are never changed. */
export interface Forecast {
  start: Date;
  end: Date;
  /** Minutes after the official start that the programme is expected to begin (0 = on time). */
  lateMinutes: number;
  /** The programme where the delay began (running over, or travel longer than the gap). */
  causeId: string | null;
}

export interface DayAnalysis {
  programmes: PlanProgramme[];
  gaps: Gap[];
  /** By programme id, for active programmes. */
  forecast: Record<string, Forecast>;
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

/** Key for `estimates` in analyseDay: previous programme id > next programme id. */
export const gapKey = (fromId: string, toId: string) => `${fromId}>${toId}`;

/**
 * `estimates` (optional): travel-time estimates for gaps without a journey, keyed by gapKey().
 * They let the engine say "leave by" before travel is planned; messages say they are estimates.
 */
export function analyseDay(all: PlanProgramme[], journeys: PlanJourney[], bufferMinutes: number, estimates?: Record<string, TravelEstimate>): DayAnalysis {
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
        facts: { a: p.title },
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
    const estimate = !journey && !sameVenue ? (estimates?.[gapKey(a.id, b.id)] ?? null) : null;
    const travel = journey ? journey.travelMinutes : sameVenue ? 0 : estimate ? estimate.minutes : null;
    const about = estimate ? "about " : "";
    const est = estimate ? ` (estimate: ${estimate.detail})` : "";
    const confirm = estimate ? " Plan the travel to confirm." : "";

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
        facts: { a: a.title, b: b.title, aEnd, bStart: b.start, overlap: -available },
      });
    }

    // A long programme can still be going on when later ones than the next start.
    for (const x of programmes.slice(0, i)) {
      const xEnd = effectiveEnd(x);
      const over = minutes(b.start, xEnd);
      if (over <= 0) continue;
      issues.push({
        kind: "OVERLAP",
        severity: "critical",
        programmeIds: [x.id, b.id],
        message: `“${x.title}” ends at ${hhmm(xEnd)} but “${b.title}” starts at ${hhmm(b.start)}: they overlap by ${dur(over)}.`,
        suggestion: "Ask the organisers to shorten or move one programme.",
        facts: { a: x.title, b: b.title, aEnd: xEnd, bStart: b.start, overlap: over },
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
          facts: { a: a.title, b: b.title, available },
        });
      }
    } else {
      slack = available - travel - bufferMinutes;
      latestDeparture = new Date(b.start.getTime() - (travel + bufferMinutes) * MS_MIN);
      if (available >= 0 && available - travel < 0) {
        status = "conflict";
        // Leaving "by" a time before the earlier programme even starts is no advice: then only
        // moving the later programme helps.
        const moveOnly = latestDeparture <= a.start;
        issues.push({
          kind: "IMPOSSIBLE_TRAVEL",
          severity: "critical",
          programmeIds: [a.id, b.id],
          message: `Travel to “${b.title}” needs ${about}${dur(travel)}${est} but there is only ${dur(available)}. The executive would arrive about ${dur(travel - available)} late.`,
          suggestion: moveOnly ? `Ask to move “${b.title}”.${confirm}` : `Leave “${a.title}” by ${hhmm(latestDeparture)}, or ask to move “${b.title}”.${confirm}`,
          facts: { a: a.title, b: b.title, travel, available, late: travel - available, leaveBy: latestDeparture, estimate: !!estimate, moveOnly },
        });
      } else if (available >= 0 && slack < 0) {
        status = status === "conflict" ? status : "tight";
        issues.push({
          kind: "TIGHT_BUFFER",
          severity: "warning",
          programmeIds: [a.id, b.id],
          message:
            available === travel
              ? `No spare time before “${b.title}” (buffer is ${dur(bufferMinutes)}${estimate ? `; travel ${about}${dur(travel)}${est}` : ""}).`
              : `Only ${dur(available - travel)} spare before “${b.title}” (buffer is ${dur(bufferMinutes)}${estimate ? `; travel ${about}${dur(travel)}${est}` : ""}).`,
          suggestion: `Leave “${a.title}” by ${hhmm(latestDeparture)} to keep the buffer.${confirm}`,
          facts: { a: a.title, b: b.title, travel, spare: available - travel, buffer: bufferMinutes, leaveBy: latestDeparture, estimate: !!estimate },
        });
      } else if (estimate && available >= 0) {
        // Enough time on the estimate, but no car or ticket is arranged yet.
        issues.push({
          kind: "NO_TRAVEL_PLAN",
          severity: "warning",
          programmeIds: [a.id, b.id],
          message: `No travel planned from “${a.title}” to “${b.title}”. Travel takes ${about}${dur(travel)}${est}.`,
          suggestion: `Leave “${a.title}” by ${hhmm(latestDeparture)}.${confirm}`,
          facts: { a: a.title, b: b.title, travel, leaveBy: latestDeparture, estimate: true },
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
          facts: { a: a.title, depart: journey.departAt, aEnd },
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
          facts: { b: b.title, arrive: journey.arriveAt, arriveBy: mustArriveBy, bStart: b.start, buffer: bufferMinutes },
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
      leaveBy: leaveBy(journey?.departAt, { status, travelMinutes: travel, latestDeparture }),
      journeyId: journey?.id ?? null,
      estimate,
    });
  }

  // Delay propagation. Unknown travel counts as 0 minutes, so only known delays are carried.
  const forecast: Record<string, Forecast> = {};
  let prev: { id: string; end: Date; causeId: string | null } | null = null;
  programmes.forEach((p, i) => {
    let start = p.start;
    let causeId: string | null = null;
    // Under way or done: its real timing is known, so earlier delays are not carried into it.
    const settled = p.status === "ONGOING" || p.status === "COMPLETED";
    if (prev && !settled) {
      const gap = gaps[i - 1];
      const arrival = new Date(prev.end.getTime() + (gap.travelMinutes ?? 0) * MS_MIN);
      if (arrival > p.start) {
        start = arrival;
        causeId = prev.causeId ?? prev.id;
      }
      // Late only because of an earlier stop (this gap on its own is fine): say so here too.
      const late = minutes(p.start, start);
      if (late > 0 && gap.status !== "conflict" && causeId) {
        const cause = programmes.find((x) => x.id === causeId);
        issues.push({
          kind: "KNOCK_ON_DELAY",
          severity: "warning",
          programmeIds: [causeId, p.id],
          message: `“${p.title}” would start about ${dur(late)} late (about ${hhmm(start)} instead of ${hhmm(p.start)}) because of the delay from “${cause?.title ?? "an earlier programme"}”.`,
          suggestion: `Tell the organisers of “${p.title}”, or shorten an earlier stop. Official times stay as they are.`,
          facts: { a: cause?.title, b: p.title, late, expected: start, bStart: p.start },
        });
      }
    }
    const lateMinutes = Math.max(0, minutes(p.start, start));
    const ownEnd = effectiveEnd(p);
    const end = new Date(ownEnd.getTime() + lateMinutes * MS_MIN);
    forecast[p.id] = { start, end, lateMinutes, causeId: lateMinutes > 0 ? causeId : null };
    prev = { id: p.id, end, causeId: lateMinutes > 0 ? causeId : ownEnd > p.officialEnd ? p.id : null };
  });

  return {
    programmes,
    gaps,
    forecast,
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
