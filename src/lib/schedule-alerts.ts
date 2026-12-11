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

/** Titles go into notifications and Telegram as one plain line: no line breaks or control characters. */
export function oneLine(text: string): string {
  return text.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ").replace(/\s+/g, " ").trim();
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
): AtRisk[] {
  const until = now.getTime() + AT_RISK_LOOKAHEAD_HOURS * 3600_000;
  return analysis.programmes
    .filter((p) => ["PLANNED", "CONFIRMED", "EN_ROUTE"].includes(p.status) && p.start.getTime() > now.getTime() && p.start.getTime() <= until)
    .flatMap((p) => {
      const f = analysis.forecast[p.id];
      if (!f || f.lateMinutes < AT_RISK_MIN_LATE) return [];
      const cause = f.causeId && f.causeId !== p.id ? analysis.programmes.find((x) => x.id === f.causeId) : undefined;
      return [{ id: p.id, title: p.title, start: p.start, expectedStart: f.start, lateMinutes: f.lateMinutes, causeTitle: cause?.title ?? null }];
    });
}

/** Once per programme slot and delay step: 10–39 min late is step 0, 40–69 step 1, and so on. */
export const atRiskKey = (r: Pick<AtRisk, "id" | "start" | "lateMinutes">) =>
  `atrisk:${r.id}:${r.start.toISOString()}:${Math.floor((r.lateMinutes - AT_RISK_MIN_LATE) / AT_RISK_STEP_MIN)}`;
