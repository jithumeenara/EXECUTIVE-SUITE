// A whole session of the house changed at once (owner, 26 Dec 2026). Pure: what the form opens with, and
// what a saved form means for the days there are. A day that has begun is never touched from here.
import { isWeekend } from "./day-states";
import { sittingDays, type Hours } from "./sitting-days";

export interface SessionDay {
  id: string;
  date: string;
  start: string;
  end: string;
  quiet: boolean;
  began: boolean;
  /** A flight or train hangs on it. */
  ticket: boolean;
}

export interface SessionPlan {
  add: { date: string; start: string; end: string }[];
  change: SessionDay[];
  off: SessionDay[];
}

/** `wanted`: the days that are to be there, with their hours; `quiet` null: every day keeps its own. `change` has the new hours. */
export function planSession(days: readonly SessionDay[], wanted: ReadonlyMap<string, Hours>, quiet: boolean | null, today: string): SessionPlan {
  const plan: SessionPlan = { add: [], change: [], off: [] };
  const there = new Set(days.map((d) => d.date));
  for (const d of days) {
    if (d.began) continue;
    const h = wanted.get(d.date);
    if (!h) plan.off.push(d);
    else if (h.start !== d.start || h.end !== d.end || (quiet !== null && d.quiet !== quiet)) plan.change.push({ ...d, ...h, quiet: quiet ?? d.quiet });
  }
  for (const [date, h] of wanted) if (!there.has(date) && date >= today) plan.add.push({ date, ...h });
  return plan;
}

export interface SessionStart {
  from: string;
  until: string;
  /** The hours most of its days have. */
  time: string;
  end: string;
  weekdays: boolean;
  quiet: boolean;
  own: Record<string, { time: string; end: string }>;
  off: string[];
}

export function sessionStart(days: readonly SessionDay[]): SessionStart {
  const ahead = days.filter((d) => !d.began);
  const count = new Map<string, number>();
  for (const d of ahead.length ? ahead : days) count.set(`${d.start}-${d.end}`, (count.get(`${d.start}-${d.end}`) ?? 0) + 1);
  const [time, end] = [...count].sort((a, b) => b[1] - a[1])[0][0].split("-");
  const [from, until] = [days[0].date, days[days.length - 1].date];
  const weekdays = !days.some((d) => isWeekend(d.date));
  const there = new Set(days.map((d) => d.date));
  return {
    from,
    until,
    time,
    end,
    weekdays,
    quiet: (ahead[0] ?? days[0]).quiet,
    own: Object.fromEntries(ahead.filter((d) => d.start !== time || d.end !== end).map((d) => [d.date, { time: d.start, end: d.end }])),
    off: sittingDays(from, until, weekdays).filter((d) => !there.has(d)),
  };
}
