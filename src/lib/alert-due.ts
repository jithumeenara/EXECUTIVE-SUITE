// Which alerts are true now (REBUILD.md 7). Pure: the server reads the rows, these functions decide.
// Each answer has a key ("what and which round"), so the same alert is made once. Days are IST day
// keys. Under the election code of conduct days are not counted and no delay alert is made.
import { EVENING, leftYetKey, MORNING, truthOf, type SentKind } from "./alerts";
import { fyEnd } from "./fund-sums";
import { parseISTDateTime } from "./time";
import { addDays, currentMove, daysBetween, inElection, isFinished, limitDay, type Hold, type Move, type Span } from "./work-rules";

export type Facts = Record<string, string | number | boolean | null>;

export interface Due {
  key: string;
  kind: SentKind;
  programmeId?: string;
  workId?: string;
  fundId?: string;
  todoId?: string;
  facts: Facts;
  sendFrom: Date;
  expiresAt: Date;
  /** False: an alert already made stays open, but no new one is made. */
  fresh: boolean;
}

export const at = (day: string, hhmm: string): Date => parseISTDateTime(`${day}T${hhmm}`)!;
const NEVER_LATER = 60;

export interface Limits {
  /** Days from the recommendation to a decision; null = not used. */
  decisionDays: number | null;
  /** Days from the sanction to the end of the work; null = not used. */
  completionDays: number | null;
  /** Days from the sanction without any payment; null = off. */
  noPaymentDays: number | null;
}

export interface DueWork {
  id: string;
  name: string;
  moves: Move[];
  hold: Hold | null;
  spent: number;
  followUpOn: string | null;
  /** Stages still ahead with an expected day. */
  ahead: { stageId: string; name: string; on: string }[];
}

/** When the morning message goes that an alert found at `now` can still join. */
export function morningFor(day: string, now: Date): Date {
  return now < at(day, "10:00") ? at(day, MORNING) : at(addDays(day, 1), MORNING);
}

/** How many days before a last date the alert goes. */
const BEFORE = 3;

export function dueForWork(w: DueWork, today: string, now: Date, election: readonly Span[], limits: Limits): Due[] {
  const out: Due[] = [];
  const morning = morningFor(today, now);
  const early = at(today, MORNING);
  const later = (days: number) => at(addDays(today, days), MORNING);
  const move = currentMove(w.moves);
  const quiet = inElection(today, election);
  const base = { workId: w.id, fresh: true };

  if (w.hold?.state === "ask" && move) {
    const still = move.added > 0;
    out.push({
      ...base,
      key: `${still ? "fileStill" : "fileStuck"}:${move.id}:${move.added}`,
      kind: still ? "fileStill" : "fileStuck",
      facts: { work: w.name, stage: move.stage.name, officer: move.officer?.name ?? null, days: w.hold.days, moveId: move.id, added: move.added },
      sendFrom: still ? morning : early,
      expiresAt: later(NEVER_LATER),
    });
  }

  // Dates: from three days before until a week after, unless the stage is reached.
  const near = (what: string, date: string, extra: Facts = {}, id = what) => {
    if (quiet || today < addDays(date, -BEFORE) || today > addDays(date, 7)) return;
    out.push({ ...base, key: `lastDate:${w.id}:${id}:${date}`, kind: "lastDate", facts: { work: w.name, what, date, ...extra }, sendFrom: early, expiresAt: at(addDays(date, 8), MORNING) });
  };
  if (!isFinished(move)) {
    for (const s of w.ahead) near("stage", s.on, { stage: s.name }, s.stageId);
    const first = (mark: string) => w.moves.filter((m) => m.stage.mark === mark).reduce<string | null>((a, m) => (a === null || m.onDay < a ? m.onDay : a), null);
    const sanction = first("sanction");
    const recommended = first("recommend");
    const started = first("started");
    if (limits.decisionDays && recommended && !sanction && !started) near("decision", limitDay(recommended, limits.decisionDays, election));
    if (limits.completionDays && sanction) near("completion", limitDay(sanction, limits.completionDays, election));
    if (limits.noPaymentDays && sanction && w.spent === 0 && !quiet) {
      const date = limitDay(sanction, limits.noPaymentDays, election);
      if (today > date && today <= addDays(date, 14))
        out.push({ ...base, key: `lastDate:${w.id}:payment:${date}`, kind: "lastDate", facts: { work: w.name, what: "payment", date, days: daysBetween(sanction, today) }, sendFrom: early, expiresAt: at(addDays(date, 15), MORNING) });
    }
  }

  // Finished in the last week (older ones were known before); rounds asked for later stay true.
  if (move && isFinished(move)) {
    const on = w.moves.filter((m) => m.stage.mark === "finished").reduce((a, m) => (m.onDay < a ? m.onDay : a), move.onDay);
    out.push({ ...base, key: `workDone:${w.id}`, kind: "workDone", facts: { work: w.name }, sendFrom: morning, expiresAt: later(14), fresh: daysBetween(on, today) <= 7 });
  }

  if (w.followUpOn === today && !isFinished(move)) out.push({ ...base, key: `followUp:${w.id}:${today}`, kind: "followUp", facts: { work: w.name }, sendFrom: early, expiresAt: later(1) });
  return out;
}

export interface DueFund {
  id: string;
  name: string;
  /** The financial year, or the first one of the period its amount covers (0: the whole term). */
  fy: number;
  /** How many years one amount covers (0: the whole term); none: one. Another length asks anew. */
  span?: number;
  /** The last day of that period; none: the end of the financial year. */
  end?: string;
  limit: number | null;
  used: number;
  /** What is left in the period; below 0: over the limit; null: no limit. */
  left: number | null;
}

export function dueForFund(f: DueFund, today: string, now: Date): Due[] {
  if (f.left === null || f.limit === null || f.limit <= 0) return [];
  const out: Due[] = [];
  const early = at(today, MORNING);
  const base = { fundId: f.id, fresh: true, sendFrom: early, expiresAt: at(addDays(today, 7), MORNING) };
  const period = f.span && f.span > 1 ? `${f.fy}x${f.span}` : `${f.fy}`;
  const percent = Math.floor(((f.limit - f.left) / f.limit) * 100);
  if (f.left < 0) out.push({ ...base, key: `fundUsed:${f.id}:${period}:over`, kind: "fundUsed", facts: { fund: f.name, level: "over", over: -f.left } });
  else if (percent >= 80) out.push({ ...base, key: `fundUsed:${f.id}:${period}:80`, kind: "fundUsed", facts: { fund: f.name, level: "80", percent, left: f.left } });
  const end = f.end ?? fyEnd(f.fy);
  const days = daysBetween(today, end);
  if (today <= end && days <= 100 && f.left > 0)
    out.push({ ...base, key: `yearEnd:${f.id}:${today.slice(0, 7)}`, kind: "yearEnd", facts: { fund: f.name, left: f.left, days }, sendFrom: morningFor(today, now), expiresAt: at(addDays(end, 1), MORNING) });
  return out;
}

export interface DueTrip {
  programmeId: string;
  title: string;
  private: boolean;
  place: string | null;
  startsAt: Date;
  /** The time asked for by the organisers; none: the start. */
  reachAt?: Date | null;
  endsAt: Date;
  /** When to leave; null = travel time not known. */
  leaveBy: Date | null;
  /** Nothing to travel (the same place as the one before). */
  noTravel: boolean;
  departed: boolean;
  /** The first flight, train or other leg there. */
  leg: { mode: string; departsAt: Date } | null;
}

const MIN = 60_000;
/** How long before a flight or train leaves the question goes. */
const LEG_LEAD: Record<string, number> = { flight: 150, train: 75 };

export function dueForTrip(t: DueTrip, now: Date, leadMinutes: number): Due | null {
  if (t.departed || (t.noTravel && !t.leg)) return null;
  const due = t.reachAt ?? t.startsAt;
  const ask = t.leg ? t.leg.departsAt.getTime() - (LEG_LEAD[t.leg.mode] ?? leadMinutes) * MIN : t.leaveBy ? t.leaveBy.getTime() - leadMinutes * MIN : due.getTime() - 30 * MIN;
  if (now.getTime() < ask || now >= t.endsAt) return null;
  return {
    key: leftYetKey(t.programmeId, due),
    kind: "leftYet",
    programmeId: t.programmeId,
    facts: { title: t.title, private: t.private, place: t.place, startsAt: due.toISOString(), leaveBy: t.leg ? null : (t.leaveBy?.toISOString() ?? null), leg: t.leg ? (t.leg.mode === "flight" || t.leg.mode === "train" ? t.leg.mode : "other") : null, legAt: t.leg?.departsAt.toISOString() ?? null },
    sendFrom: new Date(ask),
    expiresAt: t.endsAt,
    // Once they should be there nobody is asked for the first time.
    fresh: now < (t.leg ? t.leg.departsAt : due),
  };
}

/** The programme a promise was made at. */
export interface PromisedAt {
  id: string;
  title: string;
  private: boolean;
  /** Its IST day. */
  on: string;
}
/** For the words and the button; the name of a private programme never leaves the app. */
const promisedAt = (p?: PromisedAt | null): Facts => (p ? { programmeId: p.id, private: p.private, at: p.private ? null : p.title, on: p.on } : { programmeId: null, private: false, at: null, on: null });

/** How long "done" is still worth telling. */
export const DONE_FOR_MS = 24 * 3_600_000;

export function dueForPromise(p: { id: string; text: string; dueOn: string; programme?: PromisedAt | null }, today: string, now: Date): Due | null {
  const evening = at(addDays(p.dueOn, -1), EVENING);
  if (now < evening || today > p.dueOn) return null;
  return { key: `promise:${p.id}:${p.dueOn}`, kind: "promise", todoId: p.id, facts: { text: p.text, due: p.dueOn, ...promisedAt(p.programme) }, sendFrom: evening, expiresAt: at(p.dueOn, "12:00"), fresh: now < at(p.dueOn, "12:00") };
}

/** Something on To do was ticked done: told at once, for a day at most. Ticked back, it is no longer true. */
export function dueForDone(p: { id: string; text: string; doneAt: Date; by: string | null; programme?: PromisedAt | null }): Due {
  return { key: `taskDone:${p.id}:${p.doneAt.toISOString()}`, kind: "taskDone", todoId: p.id, facts: { text: p.text, by: p.by, ...promisedAt(p.programme) }, sendFrom: p.doneAt, expiresAt: new Date(p.doneAt.getTime() + DONE_FOR_MS), fresh: true };
}

/** Mondays: the week in short. `day` is today, `monday` whether it is one. */
export function dueWeekly(today: string, facts: Facts): Due | null {
  if (new Date(`${today}T00:00:00Z`).getUTCDay() !== 1) return null;
  return { key: `weekly:${today}`, kind: "weekly", facts, sendFrom: at(today, MORNING), expiresAt: at(addDays(today, 1), MORNING), fresh: true };
}

/** The alerts still true, by truthOf(key). */
export const truths = (due: readonly Due[]) => new Map(due.map((d) => [truthOf(d.key), d]));
