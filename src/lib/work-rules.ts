// Where a work's file is and whether it is stuck (REBUILD.md 6.5, 6.6, 6.4b). Pure: days are IST
// day keys "YYYY-MM-DD", today is passed in.
//
// - The newest move is where the file is now. The day count starts again on every move.
// - Days under the election code of conduct are not counted.
// - A hold may last the stage's alert days plus the days added to that hold; longer is "stuck".
// - Status: finished (green) once the stage is marked finished or bill passed; stuck (orange);
//   otherwise moving (yellow). Money changes only at bill passed (DECISIONS.md 1).

export const STAGE_MARKS = ["recommend", "sanction", "started", "finished", "billPassed"] as const;
export type StageMark = (typeof STAGE_MARKS)[number];
export const isStageMark = (v: unknown): v is StageMark => typeof v === "string" && (STAGE_MARKS as readonly string[]).includes(v);

/** The nine starting stages (DECISIONS.md 2), with the days before an alert and their marks. */
export const STARTING_STAGES: { key: string; days: number; mark?: StageMark }[] = [
  { key: "recommended", days: 6, mark: "recommend" },
  { key: "adminSanction", days: 45, mark: "sanction" },
  { key: "estimate", days: 15 },
  { key: "tender", days: 21 },
  { key: "quotationSanction", days: 6 },
  { key: "agreement", days: 6, mark: "started" },
  { key: "inProgress", days: 60 },
  { key: "finished", days: 6, mark: "finished" },
  { key: "billPassed", days: 0, mark: "billPassed" },
];

export interface Span {
  from: string;
  to: string;
}

const DAY = 86_400_000;
const ms = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const addDays = (d: string, n: number) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);

/** Whole days from `from` to `to` (0 on the same day; never negative). */
export const daysBetween = (from: string, to: string) => Math.max(0, Math.round((ms(to) - ms(from)) / DAY));

/** The periods sorted and joined where they overlap or touch, so each day is in one span only. */
function joined(periods: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const p of [...periods].filter((x) => x.from <= x.to).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))) {
    const last = out[out.length - 1];
    if (last && p.from <= addDays(last.to, 1)) {
      if (p.to > last.to) last.to = p.to;
    } else out.push({ from: p.from, to: p.to });
  }
  return out;
}

/** Days after `from` up to and including `to` that fall in an election period (each day once).
 * Worked out per period, never day by day, so a period typed for centuries costs nothing. */
export function electionDaysIn(from: string, to: string, periods: readonly Span[]): number {
  if (to <= from) return 0;
  const start = addDays(from, 1);
  let n = 0;
  for (const p of joined(periods)) {
    const a = p.from > start ? p.from : start;
    const b = p.to < to ? p.to : to;
    if (a <= b) n += daysBetween(a, b) + 1;
  }
  return n;
}

export const inElection = (day: string, periods: readonly Span[]) => periods.some((p) => p.from <= day && day <= p.to);

/** The last day of `limit` days counted from `from`, moved on by every election day inside them. */
export function limitDay(from: string, limit: number, election: readonly Span[]): string {
  let until = from;
  let left = limit;
  for (const p of joined(election)) {
    if (left === 0) break;
    if (p.to <= until) continue;
    // Free days between the day reached and the period (none when it has started already).
    const free = p.from > until ? daysBetween(until, p.from) - 1 : 0;
    if (free >= left) break;
    left -= free;
    until = p.to;
  }
  return addDays(until, left);
}

export interface Move {
  id: string;
  onDay: string;
  createdAt: number;
  stage: { id: string; name: string; alertDays: number; mark: StageMark | null };
  officer: { id: string; name: string } | null;
  /** Days added to this hold. */
  added: number;
}

export type WorkState = "done" | "next" | "ask";

export interface Hold {
  move: Move;
  /** Days the file has been here, without election days. */
  days: number;
  /** Days it may stay here (stage days + added days). */
  limit: number;
  /** The day the limit runs out (election days inside push it on). */
  until: string;
  state: WorkState;
}

/** The newest move first by day, then by the time it was recorded. */
export const currentMove = (moves: readonly Move[]): Move | null =>
  moves.reduce<Move | null>((a, m) => (!a || m.onDay > a.onDay || (m.onDay === a.onDay && m.createdAt > a.createdAt) ? m : a), null);

export const isFinished = (m: Move | null) => m?.stage.mark === "finished" || m?.stage.mark === "billPassed";
export const isClosed = (m: Move | null) => m?.stage.mark === "billPassed";

export function holdOf(moves: readonly Move[], today: string, election: readonly Span[]): Hold | null {
  const move = currentMove(moves);
  if (!move) return null;
  const limit = move.stage.alertDays + move.added;
  const days = daysBetween(move.onDay, today) - electionDaysIn(move.onDay, today, election);
  const until = limitDay(move.onDay, limit, election);
  const state: WorkState = isFinished(move) ? "done" : days > limit && !inElection(today, election) ? "ask" : "next";
  return { move, days, limit, until, state };
}

/** Stuck works first, then moving, then finished; inside each, the longest held first. */
export function byNeed<T extends { hold: Hold | null }>(works: readonly T[]): T[] {
  const rank = (h: Hold | null) => (!h ? 1 : h.state === "ask" ? 0 : h.state === "next" ? 1 : 2);
  return [...works].sort((a, b) => rank(a.hold) - rank(b.hold) || (b.hold?.days ?? 0) - (a.hold?.days ?? 0));
}
