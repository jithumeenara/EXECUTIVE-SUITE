// What kind of programme it is, and when a personal function counts as missed. Pure: used by the
// forms (a first guess from the title), the worker job (src/server/missed-functions.ts) and the tests.
import { addDaysKey, istDateKey, parseISTDateTime } from "@/lib/time";

const at10 = (dateKey: string) => parseISTDateTime(`${dateKey}T10:00`)!;

export const PROGRAMME_KINDS = ["OFFICIAL", "WEDDING", "BIRTHDAY", "FUNCTION"] as const;
export type ProgrammeKind = (typeof PROGRAMME_KINDS)[number];
export type PersonalKind = Exclude<ProgrammeKind, "OFFICIAL">;

export const isProgrammeKind = (v: unknown): v is ProgrammeKind => typeof v === "string" && (PROGRAMME_KINDS as readonly string[]).includes(v);
export const isPersonal = (kind: ProgrammeKind): kind is PersonalKind => kind !== "OFFICIAL";

// Words in a title that make a first guess. The person can always choose another kind.
const GUESSES: [PersonalKind, RegExp][] = [
  ["WEDDING", /wedding|marriage|reception|കല്യാണ|വിവാഹ|മംഗല്യ|താലികെട്ട്/iu],
  ["BIRTHDAY", /birthday|b'?day|പിറന്നാൾ|ജന്മദിന/iu],
  ["FUNCTION", /engagement|house ?warming|griha ?pravesh|naming ceremony|baptism|anniversary|നിശ്ചയ|ഗൃഹപ്രവേശ|പാലുകാച്ച|നൂലുകെട്ട്|മാമോദീസ|വാർഷിക/iu],
];

/** The kind a title suggests; official when nothing matches. */
export function guessKind(title: string): ProgrammeKind {
  for (const [kind, words] of GUESSES) if (words.test(title)) return kind;
  return "OFFICIAL";
}

/** Statuses that say the executive went (or was on the way). */
const WENT = new Set(["EN_ROUTE", "ONGOING", "COMPLETED"]);

export type MissedReason = "cancelled" | "postponed" | "notMarked";

/**
 * Why a personal function counts as missed, or null. Cancelled or postponed counts at once; a planned
 * or confirmed one only once its IST day is over and nobody marked it en route, ongoing or completed.
 * Drafts and official programmes never count.
 */
export function missedReason(p: { kind: ProgrammeKind; status: string; officialEnd: Date }, now: Date): MissedReason | null {
  if (!isPersonal(p.kind)) return null;
  if (p.status === "CANCELLED") return "cancelled";
  if (p.status === "POSTPONED") return "postponed";
  if (p.status === "DRAFT" || WENT.has(p.status)) return null;
  return istDateKey(p.officialEnd) < istDateKey(now) ? "notMarked" : null;
}

/** How far back the job looks, so turning it on does not fill the task list with old functions. */
export const MISSED_LOOKBACK_DAYS = 3;

/** The task is due at 10:00 IST the day after the function, or the next 10:00 IST when that has passed. */
export function followUpDue(officialEnd: Date, now: Date): Date {
  const after = at10(addDaysKey(istDateKey(officialEnd), 1));
  if (after > now) return after;
  const today = at10(istDateKey(now));
  return today > now ? today : at10(addDaysKey(istDateKey(now), 1));
}

/** One task per programme, ever: the key claimed in reminder_log. */
export const missedKey = (programmeId: string) => `missed-function:${programmeId}`;
