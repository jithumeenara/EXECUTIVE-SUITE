// Timed reminders: when each one is due. Pure functions (no database), unit-tested in
// tests/unit/reminders.test.ts. The worker (src/server/reminders.ts) runs them every minute.
// Reminders only tell people; they never change a programme.

export interface ReminderSettings {
  /** IST minutes after midnight for the morning schedule, or null when switched off. */
  morning: number | null;
  /** IST minutes after midnight for the end-of-day summary, or null when switched off. */
  evening: number | null;
  /** Minutes before the departure time to remind, or null when switched off. */
  departureLead: number | null;
}

export const DEFAULT_REMINDERS = { morning: "06:30", evening: "21:00", departureLead: 30 } as const;
/** A daily message is still sent this long after its time (worker restarted, laptop asleep); later it is skipped. */
export const DAILY_WINDOW_MIN = 120;
/** Ask "has it started?" this long after the start time, and "has it finished?" this long after the end. */
export const QUESTION_DELAY_MIN = 10;
/** Stop asking about a programme this long after the moment the question was due. */
export const QUESTION_STALE_MIN = 6 * 60;

const IST_OFFSET_MIN = 330;

/** "06:30" → 390; "off" or anything else invalid → null. */
export function parseClock(value: string | null | undefined): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((value ?? "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Stored settings → effective settings. Empty means the default; "off" switches the reminder off. */
export function reminderSettings(raw: { morning?: string | null; evening?: string | null; departureLead?: string | null }): ReminderSettings {
  const clock = (v: string | null | undefined, fallback: string) => (v?.trim().toLowerCase() === "off" ? null : (parseClock(v) ?? parseClock(fallback)));
  const lead = raw.departureLead?.trim().toLowerCase();
  const n = Number(lead);
  return {
    morning: clock(raw.morning, DEFAULT_REMINDERS.morning),
    evening: clock(raw.evening, DEFAULT_REMINDERS.evening),
    departureLead: lead === "off" ? null : Number.isInteger(n) && n >= 5 && n <= 180 ? n : DEFAULT_REMINDERS.departureLead,
  };
}

/** Minutes after IST midnight for an instant. */
export function istMinuteOfDay(now: Date): number {
  const m = Math.floor(now.getTime() / 60_000) + IST_OFFSET_MIN;
  return ((m % 1440) + 1440) % 1440;
}

/** Is a daily message at `clock` due now (from its time until DAILY_WINDOW_MIN later, same IST day)? */
export function dailyDue(now: Date, clock: number | null): boolean {
  if (clock === null) return false;
  const t = istMinuteOfDay(now);
  return t >= clock && t < clock + DAILY_WINDOW_MIN;
}

/** Departure reminder: due from `lead` minutes before departure until the departure itself. */
export function departureDue(departAt: Date, now: Date, lead: number | null): boolean {
  if (lead === null) return false;
  const until = departAt.getTime() - now.getTime();
  return until > 0 && until <= lead * 60_000;
}

/** A question is due QUESTION_DELAY_MIN after `at`, and not once it is stale. */
export function questionDue(at: Date, now: Date): boolean {
  const since = now.getTime() - at.getTime();
  return since >= QUESTION_DELAY_MIN * 60_000 && since < (QUESTION_DELAY_MIN + QUESTION_STALE_MIN) * 60_000;
}

/** Unique keys in the reminder log: the same reminder is never sent twice. A changed time makes a new key. */
export const reminderKey = {
  morning: (userId: string, date: string) => `morning:${userId}:${date}`,
  evening: (userId: string, date: string) => `evening:${userId}:${date}`,
  departure: (programmeId: string, departAt: Date) => `depart:${programmeId}:${departAt.toISOString()}`,
  start: (programmeId: string, userId: string, start: Date) => `ask-start:${programmeId}:${userId}:${start.toISOString()}`,
  finish: (programmeId: string, userId: string, end: Date) => `ask-finish:${programmeId}:${userId}:${end.toISOString()}`,
};

export function formatClock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}
