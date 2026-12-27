// Two programmes that do not fit after each other (owner, 25 Dec 2026): added in spite of the warning,
// they keep a red "!" between them that says how late it may get and when to leave. Pure; the sums
// are the ones of the clash check (src/lib/conflicts.ts). It goes by itself once the day fits again.
import type { DayAnalysis, PlanProgramme } from "./conflicts";

export interface DayClash {
  /** The programme that cannot be reached in time. */
  toId: string;
  /** The one before it; null when only the trip to it is late. */
  fromId: string | null;
  late: number;
  /** The last moment to leave the one before and still be there in time; null when leaving earlier does not help. */
  leaveAt: Date | null;
  /** Until when the one before is counted. */
  until: Date | null;
  due: Date;
  /** When the planned flight or train arrives. */
  arrives: Date | null;
  /** Too far by car: a flight or train is needed. */
  far?: boolean;
  /** Minutes at the one before when they leave at `leaveAt`, and what is counted now. */
  there?: number;
  counted?: number;
  /** "So many minutes are enough" may be asked (DECISIONS 99). */
  ask?: boolean;
  /** The one before, when it is on another day than the list of the page. */
  from?: { title: string; kind: string } | null;
}
/** Less than this at a programme is no visit: it is not asked whether it is enough. */
export const ENOUGH_MIN = 10;

const MIN = 60_000;

/** By the id of the later programme; one mark each, the longest delay. */
export function clashesOf(day: Pick<DayAnalysis, "programmes" | "gaps" | "issues" | "entry">): Map<string, DayClash> {
  const out = new Map<string, DayClash>();
  const byId = new Map<string, PlanProgramme>([...(day.entry ? [day.entry.from] : []), ...day.programmes].map((p) => [p.id, p]));
  const keep = (c: DayClash) => {
    const old = out.get(c.toId);
    if (c.late > 0 && !byId.get(c.toId)?.there && (!old || c.late > old.late)) out.set(c.toId, c);
  };
  for (const g of [...day.gaps, ...(day.entry ? [day.entry.gap] : [])]) {
    const a = byId.get(g.fromId);
    const b = byId.get(g.toId);
    if (g.status !== "conflict" || !a || !b) continue;
    const from = { title: a.title, kind: a.kind ?? "official" };
    const until = new Date(b.start.getTime() - g.availableMinutes * MIN);
    const needed = (g.travelMinutes ?? 0) + g.breakMinutes;
    const late = needed - g.availableMinutes;
    const leave = new Date(b.start.getTime() - needed * MIN);
    // Nobody can leave before it has begun.
    if (!g.arrivesAt) {
      const leaveAt = leave > a.start && !g.far ? leave : null;
      const begins = a.begins ?? a.start;
      const there = Math.round((leave.getTime() - begins.getTime()) / MIN);
      const counted = Math.round((until.getTime() - begins.getTime()) / MIN);
      const ask = leaveAt !== null && g.travelMinutes !== null && there >= ENOUGH_MIN && there < counted && !a.fixedEnd && a.status !== "DRAFT" && a.kind !== "private" && b.kind !== "private";
      keep({ toId: b.id, fromId: a.id, late, leaveAt, until, due: b.start, arrives: null, far: g.far, there, counted, ask, from });
      continue;
    }
    // A flight or train leaves when it leaves: it comes in late, or the two overlap.
    const behind = Math.round((g.arrivesAt.getTime() - b.start.getTime()) / MIN);
    if (behind > 0) keep({ toId: b.id, fromId: a.id, late: behind, leaveAt: null, until, due: b.start, arrives: g.arrivesAt, from });
    else keep({ toId: b.id, fromId: a.id, late: -g.availableMinutes, leaveAt: null, until, due: b.start, arrives: null, from });
  }
  for (const i of day.issues) {
    if (i.severity !== "critical") continue;
    const b = byId.get(i.programmeIds.at(-1)!);
    if (!b) continue;
    // The trip to the first programme of the day.
    if (i.kind === "LATE_ARRIVAL" && i.facts.arrive && i.programmeIds.length === 1) keep({ toId: b.id, fromId: null, late: Math.round((i.facts.arrive.getTime() - b.start.getTime()) / MIN), leaveAt: null, until: null, due: b.start, arrives: i.facts.arrive });
    // A long one that is still going on when a later one than the next starts.
    if (i.kind === "OVERLAP" && !out.has(b.id)) keep({ toId: b.id, fromId: i.programmeIds[0], late: i.facts.overlap ?? 0, leaveAt: null, until: i.facts.aEnd ?? null, due: b.start, arrives: null });
  }
  return out;
}
