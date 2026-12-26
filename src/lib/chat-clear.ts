// Clearing a Telegram chat, as chosen for each person (owner, 26 Dec 2026). Pure.
// Telegram lets a bot take a message away for 48 hours only, so whoever chose to clear loses a
// message shortly before that at the latest. What the app keeps does not change.

export const CLEAR_AFTER = ["never", "day", "three", "five"] as const;
export type ClearAfter = (typeof CLEAR_AFTER)[number];
export const isClearAfter = (v: unknown): v is ClearAfter => typeof v === "string" && (CLEAR_AFTER as readonly string[]).includes(v);

const HOUR = 3_600_000;
/** After this Telegram refuses. */
export const GONE_AFTER = 48 * HOUR;
/** The last moment to do it, with room for a worker that was off for a while. */
export const AT_LATEST = 46 * HOUR;

/** May this message go now? `ends`: when the programmes of the last days ended. The caller knows that it is answered or over. */
export function clearNow(choice: ClearAfter, sentAt: Date, now: Date, ends: readonly Date[]): boolean {
  const age = now.getTime() - sentAt.getTime();
  if (choice === "never" || age < 0 || age >= GONE_AFTER) return false;
  if (age >= AT_LATEST) return true;
  if (choice === "day") return age >= 24 * HOUR;
  return ends.filter((e) => e > sentAt && e <= now).length >= (choice === "three" ? 3 : 5);
}
