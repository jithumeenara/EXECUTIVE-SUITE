// The "Add programme" popup (pure, shared by the browser and the server): how long a programme may
// be there, its start and end as typed in India time, and the one answer it shows: does it fit?

import type { Gap, Issue } from "./conflicts";

/** Minutes to choose from; anything else is typed in the full form. */
export const QUICK_LENGTHS = [30, 60, 90, 120, 180, 240] as const;

/** "2026-12-16", "23:30", 60 → "2026-12-16T23:30" and "2026-12-17T00:30"; null when day or time is not valid. */
export function quickSlot(date: string, time: string, minutes: number): { start: string; end: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/.exec(`${date}T${time}`);
  if (!m || !(QUICK_LENGTHS as readonly number[]).includes(minutes)) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const start = new Date(Date.UTC(y, mo - 1, d, h, mi)).toISOString().slice(0, 16);
  if (start !== `${date}T${time}`) return null; // 31 February and the like
  return { start, end: new Date(Date.UTC(y, mo - 1, d, h, mi + minutes)).toISOString().slice(0, 16) };
}

/** First time offered: 10:00, or for today the next half hour. `now` is "HH:mm" in India time. */
export function quickStart(isToday: boolean, now: string): string {
  if (!isToday) return "10:00";
  const [h, m] = now.split(":").map(Number);
  const next = Math.min(23 * 60 + 30, Math.floor((h * 60 + m) / 30) * 30 + 30);
  return `${String(Math.floor(next / 60)).padStart(2, "0")}:${next % 60 === 0 ? "00" : "30"}`;
}

/** clash = red, tight = amber, ok = green, unknown = no travel time to say it with. */
export type SlotTone = "ok" | "tight" | "clash" | "unknown";

const TIGHT: Issue["kind"][] = ["TIGHT_BUFFER", "LATE_ARRIVAL", "EARLY_DEPARTURE", "KNOCK_ON_DELAY", "DUPLICATE"];

/** The issues worth showing in the popup: a missing place or an unplanned journey is normal at this point. */
export const shownIssues = <T extends Pick<Issue, "kind" | "severity">>(issues: T[]): T[] => issues.filter((i) => i.severity === "critical" || TIGHT.includes(i.kind));

export function slotTone(issues: Pick<Issue, "kind" | "severity">[], gaps: Pick<Gap, "travelMinutes">[]): SlotTone {
  if (issues.some((i) => i.severity === "critical")) return "clash";
  if (shownIssues(issues).length > 0) return "tight";
  return gaps.some((g) => g.travelMinutes === null) ? "unknown" : "ok";
}
