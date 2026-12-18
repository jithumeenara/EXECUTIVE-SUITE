// Schedule-change alerts: who hears about a change, and when it is worth an alert at all.

/** Changes to programmes starting within this many hours are announced. */
export const ALERT_WINDOW_HOURS = 48;

/**
 * True when one of the slots (old or new start) is close enough to matter: from an hour ago
 * (a programme that is just starting) to ALERT_WINDOW_HOURS ahead.
 */
export function isNearTerm(starts: (Date | null | undefined)[], now = new Date(), hours = ALERT_WINDOW_HOURS): boolean {
  const from = now.getTime() - 60 * 60_000;
  const to = now.getTime() + hours * 60 * 60_000;
  return starts.some((s) => s instanceof Date && s.getTime() >= from && s.getTime() <= to);
}

/**
 * Programmes on the schedule. Changes to anything else (a draft, or a programme already
 * cancelled, postponed or completed) are not announced as schedule changes.
 */
export const ON_SCHEDULE: readonly string[] = ["PLANNED", "CONFIRMED", "EN_ROUTE", "ONGOING"];

/**
 * Titles go into notifications and Telegram as one plain line: no line breaks, control characters or
 * direction marks. The two joiners stay: Malayalam letters need them.
 */
export function oneLine(text: string): string {
  return text.replace(/(?:[\p{Cc}\u2028\u2029]|(?![\u200c\u200d])\p{Cf})+/gu, " ").replace(/\s+/g, " ").trim();
}

/** A programme expected to start at least this late is announced as at risk. */
export const AT_RISK_MIN_LATE = 10;
/** …when it starts within this many hours. */
export const AT_RISK_LOOKAHEAD_HOURS = 4;
/** A new alert goes out each time the expected delay grows by another step of this size. */
export const AT_RISK_STEP_MIN = 30;

export interface AtRisk {
  id: string;
  title: string;
  start: Date;
  expectedStart: Date;
  lateMinutes: number;
  /** Title of the programme where the delay began (running over or long travel), if known. */
  causeTitle: string | null;
}

/**
 * Programmes that may be missed or reached late, from the conflict engine's forecast (running over
 * and travel time). Only programmes not yet started, starting within the look-ahead window.
 */
export function atRiskProgrammes(
  analysis: { programmes: { id: string; title: string; start: Date; status: string }[]; forecast: Record<string, { start: Date; lateMinutes: number; causeId: string | null }> },
  now = new Date(),
  /** Programmes everyone may see named (OPEN): a private one that runs over is never named as the cause. */
  open: ReadonlySet<string>,
): AtRisk[] {
  const until = now.getTime() + AT_RISK_LOOKAHEAD_HOURS * 3600_000;
  return analysis.programmes
    .filter((p) => ["PLANNED", "CONFIRMED", "EN_ROUTE"].includes(p.status) && p.start.getTime() > now.getTime() && p.start.getTime() <= until)
    .flatMap((p) => {
      const f = analysis.forecast[p.id];
      if (!f || f.lateMinutes < AT_RISK_MIN_LATE) return [];
      const cause = f.causeId && f.causeId !== p.id && open.has(f.causeId) ? analysis.programmes.find((x) => x.id === f.causeId) : undefined;
      return [{ id: p.id, title: p.title, start: p.start, expectedStart: f.start, lateMinutes: f.lateMinutes, causeTitle: cause?.title ?? null }];
    });
}

/** Once per programme slot and delay step: 10–39 min late is step 0, 40–69 step 1, and so on. */
export const atRiskKey = (r: Pick<AtRisk, "id" | "start" | "lateMinutes">) =>
  `atrisk:${r.id}:${r.start.toISOString()}:${Math.floor((r.lateMinutes - AT_RISK_MIN_LATE) / AT_RISK_STEP_MIN)}`;

/** Minutes after the official start before an unmarked programme goes to the Lead PA. */
export const ESCALATE_AFTER_MIN = 30;
/**
 * Escalated only within this many hours after the (forecast) start: after a worker outage, older
 * ones are not sent in a pile. The dashboard still shows every unmarked programme.
 */
export const ESCALATE_WITHIN_HOURS = 2;
/** How far back the worker looks for official starts (a forecast start can be hours after the official one). */
export const ESCALATE_LOOKBACK_HOURS = 12;

/**
 * Programmes whose start passed ESCALATE_AFTER_MIN ago and that nobody marked as started
 * (still planned, confirmed or en route). Drafts, cancelled and postponed ones are never escalated.
 * The clock runs from the forecast start (`expectedStart`) when it is later than the official one:
 * while the previous programme is recorded as running over, the next one is not "unmarked" yet.
 */
export function unmarkedProgrammes<T extends { id: string; start: Date; status: string; expectedStart?: Date | null }>(programmes: T[], now = new Date(), afterMin = ESCALATE_AFTER_MIN): T[] {
  return programmes.filter((p) => {
    const from = p.expectedStart && p.expectedStart > p.start ? p.expectedStart : p.start;
    const since = now.getTime() - from.getTime();
    return ["PLANNED", "CONFIRMED", "EN_ROUTE"].includes(p.status) && since >= afterMin * 60_000 && since <= ESCALATE_WITHIN_HOURS * 3600_000;
  });
}

export const escalationKey = (p: { id: string; start: Date }) => `escalate:${p.id}:${p.start.toISOString()}`;

/** A task reminder goes to the assignee this many minutes before it is due. */
export const TASK_REMINDER_MIN = 30;

/** Due within the next TASK_REMINDER_MIN minutes (or just now), not done, with someone to tell. */
export function tasksDueSoon<T extends { dueAt: Date | null; status: string; assigneeId: string | null }>(tasks: T[], now = new Date()): T[] {
  return tasks.filter((t) => {
    if (!t.dueAt || !t.assigneeId || t.status === "DONE") return false;
    const until = t.dueAt.getTime() - now.getTime();
    return until <= TASK_REMINDER_MIN * 60_000 && until > -5 * 60_000;
  });
}

/** Once per task, due time and assignee: a task handed to someone else is told to them too. */
export const taskReminderKey = (t: { id: string; dueAt: Date; assigneeId: string }) => `task:${t.id}:${t.dueAt.toISOString()}:${t.assigneeId}`;
