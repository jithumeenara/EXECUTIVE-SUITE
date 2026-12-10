// Offline view of today (research report item 14). The dashboard saves a small, read-only copy of
// today's schedule on the device; it is shown when the network drops. It holds no phone numbers, notes,
// driver or finance details, is valid only for the day it was saved (India time), and is wiped on sign-out
// and on the sign-in page. Browser storage is not encrypted by the app, so keep the copy minimal.

export const OFFLINE_DAY_KEY = "es.offlineDay.v1";

export interface OfflineItem {
  title: string;
  /** "HH:MM" (IST) */
  start: string;
  end: string;
  venue: string | null;
  status: string;
  cancelled: boolean;
  lateMinutes: number;
  /** "HH:MM" to leave for the next programme, when travel is known. */
  leaveBy: string | null;
}

export interface OfflineDay {
  v: 1;
  userId: string;
  /** "YYYY-MM-DD" (IST) */
  dateKey: string;
  savedAt: string;
  executive: string;
  items: OfflineItem[];
}

/** Today's date in India time, in the browser or on the server. */
export function istTodayKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const isStr = (v: unknown): v is string => typeof v === "string";

/** The saved copy, if it is well-formed and for today; otherwise null. */
export function parseOfflineDay(raw: string | null, todayKey: string): OfflineDay | null {
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const d = v as Record<string, unknown>;
  if (d.v !== 1 || !isStr(d.userId) || !isStr(d.dateKey) || !isStr(d.savedAt) || !isStr(d.executive) || !Array.isArray(d.items)) return null;
  if (d.dateKey !== todayKey) return null;
  const items = d.items.filter(
    (i): i is OfflineItem =>
      !!i && typeof i === "object" && isStr((i as OfflineItem).title) && isStr((i as OfflineItem).start) && isStr((i as OfflineItem).end) && isStr((i as OfflineItem).status),
  );
  return { v: 1, userId: d.userId, dateKey: d.dateKey, savedAt: d.savedAt, executive: d.executive, items };
}
