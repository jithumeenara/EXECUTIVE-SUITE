// Which alerts are true now (REBUILD.md 7). Pure: the server reads the rows, these functions decide.
// Each answer has a key ("what and which round"), so the same alert is made once. Days are IST day
// keys. Under the election code of conduct days are not counted and no delay alert is made.
import { arrivedYetKey, AT_ONCE, EVENING, leftYetKey, MORNING, overYetKey, truthOf, type SentKind } from "./alerts";
import { fyEnd } from "./fund-sums";
import { istDateKey, parseISTDateTime } from "./time";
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
/** Messages counted in days go between eight in the morning and this. */
const NIGHT = "20:00";
/** Messages of their own, but counted in days all the same. */
const IN_DAYS: ReadonlySet<SentKind> = new Set(["fileStuck", "lastDate", "fundUsed"]);
/** So long after eight it would be too late to have waited. */
const TOO_LATE_MS = 4 * 3_600_000;

/**
 * Counted in days and its hour is past (added in the evening, or the server was off): it waits until
 * eight (owner, 26 Dec 2026). Not when it is about today or tomorrow, nor when it ends soon after eight.
 */
export function waitsForMorning(kind: SentKind, f: Facts, expiresAt: Date, now: Date): boolean {
  const today = istDateKey(now);
  if ((AT_ONCE.has(kind) && !IN_DAYS.has(kind)) || (now >= at(today, MORNING) && now < at(today, NIGHT))) return false;
  const next = now < at(today, MORNING) ? at(today, MORNING) : at(addDays(today, 1), MORNING);
  if (expiresAt.getTime() <= next.getTime() + TOO_LATE_MS) return false;
  const day = typeof f.day === "string" ? f.day : typeof f.departs === "string" ? istDateKey(new Date(f.departs)) : null;
  return day === null || day > addDays(today, 1);
}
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
  /** The time to leave is not told (after a private programme): it only says when to ask. */
  leaveHidden?: boolean;
  /** Nothing to travel (the same place as the one before). */
  noTravel: boolean;
  departed: boolean;
  departedAt?: Date | null;
  arrived?: boolean;
  /** The way there in minutes, as far as it is known. */
  minutes?: number | null;
  /** Minutes of a break really taken on the way. */
  taken?: number | null;
  /** When the last flight or train there arrives. */
  landing?: Date | null;
  /** The question that is open now: "arrived?", or "left?" again at a later time. */
  open?: { arrived?: boolean; leftAgain?: Date | null; left?: boolean };
  /** The first flight, train or other leg there. */
  leg: { mode: string; departsAt: Date; /** When to leave for it: the road to the station counted. */ leaveBy?: Date | null } | null;
}

const MIN = 60_000;
/** How long before a flight or train leaves the question goes. */
export const LEG_LEAD: Record<string, number> = { flight: 150, train: 75 };

/** How long "arrived?" and "left there?" are still worth asking for the first time, and answering. */
const FRESH_MS = 60 * MIN;
export const ANSWER_FOR_MS = 120 * MIN;
/** The way there when nothing is known about it. */
const USUAL_WAY = 15;

/** When "arrived?" is asked: at the time to be there, or later when they cannot be there before. */
export function arriveAsk(t: DueTrip): Date {
  const due = t.reachAt ?? t.startsAt;
  const way = ((t.minutes ?? (t.departedAt ? 0 : USUAL_WAY)) + (t.taken ?? 0)) * MIN;
  const from = t.departedAt ? t.departedAt.getTime() + way : t.open?.leftAgain ? t.open.leftAgain.getTime() + way : 0;
  return new Date(Math.max(due.getTime(), from, t.landing?.getTime() ?? 0));
}

/** When "left yet?" is asked. */
export function leaveAsk(t: DueTrip, leadMinutes: number): number {
  const due = t.reachAt ?? t.startsAt;
  if (t.leg?.leaveBy) return t.leg.leaveBy.getTime() - leadMinutes * MIN;
  return t.leg ? t.leg.departsAt.getTime() - (LEG_LEAD[t.leg.mode] ?? leadMinutes) * MIN : t.leaveBy ? t.leaveBy.getTime() - leadMinutes * MIN : due.getTime() - 30 * MIN;
}

/** Until the time to be there "left yet?"; from then on, or once they have left, "arrived?". */
export function dueForTrip(t: DueTrip, now: Date, leadMinutes: number): Due | null {
  if (t.arrived || (t.noTravel && !t.leg)) return null;
  const due = t.reachAt ?? t.startsAt;
  const there = arriveAsk(t);
  if (t.departed || t.open?.arrived || now >= there) {
    const expiresAt = new Date(Math.max(there.getTime(), t.endsAt.getTime()) + ANSWER_FOR_MS);
    if (now >= expiresAt) return null;
    return {
      key: arrivedYetKey(t.programmeId, due),
      kind: "arrivedYet",
      programmeId: t.programmeId,
      facts: { title: t.title, private: t.private, place: t.place, startsAt: due.toISOString(), onTime: there <= due },
      sendFrom: there,
      expiresAt,
      fresh: now.getTime() < there.getTime() + FRESH_MS,
    };
  }
  const ask = leaveAsk(t, leadMinutes);
  // One that is open stays, also when more time was asked for and the time to leave moved.
  if ((now.getTime() < ask && !t.open?.left) || now >= t.endsAt) return null;
  return {
    key: leftYetKey(t.programmeId, due),
    kind: "leftYet",
    programmeId: t.programmeId,
    facts: { title: t.title, private: t.private, place: t.place, startsAt: due.toISOString(), leaveBy: (t.leg ? t.leg.leaveBy : t.leaveHidden ? null : t.leaveBy)?.toISOString() ?? null, leg: t.leg ? (t.leg.mode === "flight" || t.leg.mode === "train" ? t.leg.mode : "other") : null, legAt: t.leg?.departsAt.toISOString() ?? null },
    sendFrom: new Date(ask),
    expiresAt: t.endsAt,
    // Once they should be there nobody is asked for the first time.
    fresh: now < (t.leg ? t.leg.departsAt : due),
  };
}

export interface DueOver {
  programmeId: string;
  title: string;
  private: boolean;
  place: string | null;
  startsAt: Date;
  endsAt: Date;
  arrivedAt: Date | null;
  over: boolean;
  /** "Left there?" is open already (it may wait until later). */
  open: boolean;
  /** "Arrived?" was put off: they are not there yet. */
  onTheWay: boolean;
  /** When the next programme of the day asks "left yet?"; 0 when they have left for it. */
  nextAsk: number | null;
}
/** At least so long at a programme before it is asked whether it is over. */
const STAY_MIN = 30;

/** "Left there?" at the end of a programme, unless the question about the next one says the same. */
export function dueForOver(p: DueOver, now: Date): Due | null {
  if (p.over || p.onTheWay) return null;
  if (p.nextAsk !== null && p.nextAsk < p.endsAt.getTime() + 90 * MIN) return null;
  const ask = Math.max(p.endsAt.getTime(), (p.arrivedAt?.getTime() ?? 0) + STAY_MIN * MIN);
  if ((now.getTime() < ask && !p.open) || now.getTime() >= ask + ANSWER_FOR_MS) return null;
  return {
    key: overYetKey(p.programmeId, p.startsAt),
    kind: "overYet",
    programmeId: p.programmeId,
    facts: { title: p.title, private: p.private, place: p.place, startsAt: p.startsAt.toISOString() },
    sendFrom: new Date(ask),
    expiresAt: new Date(ask + ANSWER_FOR_MS),
    fresh: now.getTime() < ask + FRESH_MS,
  };
}

/** A vehicle's paper or a driving licence that ends soon: once 30 days before, once 7 days before. */
export interface DuePaper {
  /** The paper's id, or "licence-<person>". */
  id: string;
  on: string;
  /** "insurance" … or "licence"; "other" has its own name. */
  paper: string;
  label: string | null;
  vehicle: string | null;
  person: string | null;
  vehicleId: string | null;
  personId: string | null;
  /** Who drives it, or whose licence it is: the only driver who is told. */
  driverId: string | null;
}
export const PAPER_DAYS = [30, 7] as const;

export function dueForPaper(p: DuePaper, today: string, now: Date): Due | null {
  const days = daysBetween(today, p.on);
  if (p.on < today || days > PAPER_DAYS[0]) return null;
  const level = days <= PAPER_DAYS[1] ? PAPER_DAYS[1] : PAPER_DAYS[0];
  return {
    key: `paperEnds:${p.id}:${p.on}:${level}`,
    kind: "paperEnds",
    facts: { paper: p.paper, label: p.label, vehicle: p.vehicle, person: p.person, vehicleId: p.vehicleId, personId: p.personId, driverId: p.driverId, date: p.on, level },
    sendFrom: morningFor(today, now),
    expiresAt: at(addDays(p.on, 1), MORNING),
    fresh: true,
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

/** Something on To do ended: told at once, for a day at most. Ticked back, it is no longer true. */
export function dueForDone(p: { id: string; text: string; doneAt: Date; by: string | null; how?: string | null; note?: string | null; programme?: PromisedAt | null }): Due {
  return { key: `taskDone:${p.id}:${p.doneAt.toISOString()}`, kind: "taskDone", todoId: p.id, facts: { text: p.text, by: p.by, how: p.how ?? null, note: p.programme && !p.programme.private ? (p.note ?? null) : null, ...promisedAt(p.programme) }, sendFrom: p.doneAt, expiresAt: new Date(p.doneAt.getTime() + DONE_FOR_MS), fresh: true };
}

/** Mondays: the week in short. `day` is today, `monday` whether it is one. */
export function dueWeekly(today: string, facts: Facts): Due | null {
  if (new Date(`${today}T00:00:00Z`).getUTCDay() !== 1) return null;
  return { key: `weekly:${today}`, kind: "weekly", facts, sendFrom: at(today, MORNING), expiresAt: at(addDays(today, 1), MORNING), fresh: true };
}

/** The alerts still true, by truthOf(key). */
export const truths = (due: readonly Due[]) => new Map(due.map((d) => [truthOf(d.key), d]));
