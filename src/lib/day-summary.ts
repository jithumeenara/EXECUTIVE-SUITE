// End-of-day summary: what happened to each programme, from its status history.
// Reads only; official times are never changed.
import { effectiveEnd, type PlanStatus } from "./conflicts";

export interface SummaryProgramme {
  id: string;
  title: string;
  officialStart: Date;
  officialEnd: Date;
  expectedEnd: Date | null;
  status: PlanStatus;
  events: { toStatus: PlanStatus; createdAt: Date }[];
}

export type Outcome = "completed" | "missed" | "cancelled" | "postponed" | "in_progress" | "upcoming";

export interface SummaryRow {
  id: string;
  title: string;
  outcome: Outcome;
  officialStart: Date;
  officialEnd: Date;
  /** First time it was marked ongoing; null when it was only said to be over (both marks at once). */
  actualStart: Date | null;
  /** Time it was marked completed (last time, if reopened). */
  actualEnd: Date | null;
  /** Minutes recorded as "running over" (expected end after official end). */
  extendedMinutes: number;
  /** Minutes it started after the official start (only when it started late). */
  lateStartMinutes: number;
}

const mins = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 60_000);

export function summariseDay(programmes: SummaryProgramme[], now: Date) {
  const rows: SummaryRow[] = programmes
    .slice()
    .sort((a, b) => a.officialStart.getTime() - b.officialStart.getTime())
    .map((p) => {
      const events = p.events.slice().sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      const began = events.find((e) => e.toStatus === "ONGOING")?.createdAt ?? null;
      const actualStart = events.some((e) => e.toStatus === "COMPLETED" && e.createdAt.getTime() === began?.getTime()) ? null : began;
      const actualEnd = p.status === "COMPLETED" ? ([...events].reverse().find((e) => e.toStatus === "COMPLETED")?.createdAt ?? null) : null;
      const outcome: Outcome =
        p.status === "COMPLETED" ? "completed"
        : p.status === "CANCELLED" ? "cancelled"
        : p.status === "POSTPONED" ? "postponed"
        : p.status === "ONGOING" ? "in_progress"
        : effectiveEnd(p) <= now ? "missed"
        : "upcoming";
      return {
        id: p.id,
        title: p.title,
        outcome,
        officialStart: p.officialStart,
        officialEnd: p.officialEnd,
        actualStart,
        actualEnd,
        extendedMinutes: p.expectedEnd && p.expectedEnd > p.officialEnd ? mins(p.officialEnd, p.expectedEnd) : 0,
        lateStartMinutes: actualStart ? Math.max(0, mins(p.officialStart, actualStart)) : 0,
      };
    });
  const count = (o: Outcome) => rows.filter((r) => r.outcome === o).length;
  return {
    rows,
    totals: {
      completed: count("completed"),
      missed: count("missed"),
      cancelledOrPostponed: count("cancelled") + count("postponed"),
      extended: rows.filter((r) => r.extendedMinutes > 0).length,
      extendedMinutes: rows.reduce((s, r) => s + r.extendedMinutes, 0),
      lateStarts: rows.filter((r) => r.lateStartMinutes >= 10).length,
    },
  };
}
