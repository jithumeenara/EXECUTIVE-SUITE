// Telegram bot: commands, keyboards and message text. Pure functions (no network, no database).
//
// Everything a Telegram client sends (text, callback data) is untrusted input: it is parsed with
// strict patterns here, and the server checks permissions again for every request.
// Messages are plain text (no parse_mode), so names and titles cannot inject formatting or links.

import { formatDuration, formatTime } from "@/lib/time";
export type InlineButton = { text: string; callback_data: string };
export type InlineKeyboard = { inline_keyboard: InlineButton[][] };

export type Command =
  | { kind: "start"; code: string | null }
  | { kind: "schedule" }
  | { kind: "today" }
  | { kind: "tomorrow" }
  | { kind: "next" }
  | { kind: "help" }
  | { kind: "unlink" }
  | { kind: "text"; text: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "/schedule", "schedule", "Schedule@MyBot" → schedule; "/start abc" → start with code. */
export function parseCommand(raw: string): Command {
  const text = raw.trim().slice(0, 200);
  const m = /^\/?([A-Za-z]+)(?:@[A-Za-z0-9_]+)?(?:\s+(.*))?$/.exec(text);
  const word = m?.[1]?.toLowerCase();
  const arg = m?.[2]?.trim() ?? "";
  if (word === "start" && text.startsWith("/")) return { kind: "start", code: /^[A-Za-z0-9_-]{16,64}$/.test(arg) ? arg : null };
  if (!arg) {
    if (word === "schedule" || word === "programmes" || word === "calendar") return { kind: "schedule" };
    if (word === "today") return { kind: "today" };
    if (word === "tomorrow") return { kind: "tomorrow" };
    if (word === "next") return { kind: "next" };
    if (word === "help") return { kind: "help" };
    if ((word === "stop" || word === "unlink") && text.startsWith("/")) return { kind: "unlink" };
  }
  return { kind: "text", text };
}

const pad = (n: number) => String(n).padStart(2, "0");
const daysInMonth = (year: number, month1: number) => new Date(Date.UTC(year, month1, 0)).getUTCDate();

export function monthLabel(monthKey: string, long = false): string {
  const [y, m] = monthKey.split("-").map(Number);
  return `${(long ? MONTHS_LONG : MONTHS)[m - 1]} ${y}`;
}

/** Month buttons from the month of `todayKey`, three per row. */
export function monthKeyboard(todayKey: string, count = 12): InlineKeyboard {
  let [y, m] = todayKey.split("-").map(Number);
  const buttons: InlineButton[] = [];
  for (let i = 0; i < count; i++) {
    const key = `${y}-${pad(m)}`;
    buttons.push({ text: monthLabel(key), callback_data: `m:${key}` });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  const rows: InlineButton[][] = [];
  for (let i = 0; i < buttons.length; i += 3) rows.push(buttons.slice(i, i + 3));
  return { inline_keyboard: rows };
}

/** Day buttons for a month, seven per row, plus "back to months". */
export function dayKeyboard(monthKey: string): InlineKeyboard {
  const [y, m] = monthKey.split("-").map(Number);
  const days = daysInMonth(y, m);
  const rows: InlineButton[][] = [];
  for (let d = 1; d <= days; d += 7) {
    const row: InlineButton[] = [];
    for (let x = d; x < d + 7 && x <= days; x++) row.push({ text: String(x), callback_data: `d:${monthKey}-${pad(x)}` });
    rows.push(row);
  }
  rows.push([{ text: "‹ Months", callback_data: "months" }]);
  return { inline_keyboard: rows };
}

function validDate(y: number, m: number, d: number): string | null {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Buttons on a programme question: start (→ ongoing), held (took place), done (→ completed), x15/x30/x45 (running over). */
/** "xoth": running over by another number of minutes, typed as the next message. */
export const PROGRAMME_VERBS = ["start", "held", "done", "x15", "x30", "x45", "xoth"] as const;
export type ProgrammeVerb = (typeof PROGRAMME_VERBS)[number];

export type Callback =
  | { kind: "month"; month: string }
  | { kind: "day"; date: string }
  | { kind: "months" }
  | { kind: "programme"; verb: ProgrammeVerb; programmeId: string; fromEnd: Date | null }
  | { kind: "trip"; end: TripEnd; journeyId: string };

/** A driver's tap on the message of their trip. */
export type TripEnd = "departed" | "arrived";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseCallback(data: string | undefined): Callback | null {
  if (!data || data.length > 64) return null;
  if (data === "months") return { kind: "months" };
  let m = /^m:(\d{4})-(\d{2})$/.exec(data);
  if (m) return validDate(+m[1], +m[2], 1) ? { kind: "month", month: `${m[1]}-${m[2]}` } : null;
  // p:<verb>:<programme id>[:<end the question showed, minutes since 1970 in base 36>]
  const p = /^p:([a-z0-9]{3,5}):([^:]+)(?::([0-9a-z]{1,10}))?$/.exec(data);
  if (p) {
    if (!(PROGRAMME_VERBS as readonly string[]).includes(p[1]) || !UUID.test(p[2])) return null;
    if (p[3] && !p[1].startsWith("x")) return null; // only the running-over buttons carry an end
    return { kind: "programme", verb: p[1] as ProgrammeVerb, programmeId: p[2], fromEnd: endFromTag(p[3]) };
  }
  // t:dep|arr:<journey id>
  const t = /^t:(dep|arr):(.+)$/.exec(data);
  if (t) return UUID.test(t[2]) ? { kind: "trip", end: t[1] === "dep" ? "departed" : "arrived", journeyId: t[2] } : null;
  m = /^d:(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  if (m) {
    const date = validDate(+m[1], +m[2], +m[3]);
    return date ? { kind: "day", date } : null;
  }
  return null;
}

/** Adds days to "YYYY-MM-DD". */
export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/**
 * A typed date: "15" (in the month chosen before), "15 Jan", "Jan 15", "15 January 2027",
 * "15/1", "15/01/2027", "2027-01-15", "today", "tomorrow". A day/month without a year means the
 * next such date from today.
 */
export function parseDateText(raw: string, todayKey: string, pendingMonth: string | null): string | null {
  const text = raw.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/[.,]/g, " ").replace(/\s+/g, " ");
  if (text === "today") return todayKey;
  if (text === "tomorrow") return addDays(todayKey, 1);
  const [ty, tm] = todayKey.split("-").map(Number);
  const nextOccurrence = (m: number, d: number) => {
    const thisYear = validDate(ty, m, d);
    if (thisYear && thisYear >= todayKey) return thisYear;
    return validDate(ty + 1, m, d);
  };
  let m = /^(\d{1,2})$/.exec(text);
  if (m) {
    if (pendingMonth) {
      const [py, pm] = pendingMonth.split("-").map(Number);
      return validDate(py, pm, +m[1]);
    }
    // The next month (from this one) that has this day: "30" on 31 Jan means 30 Mar.
    for (let k = 0; k < 13; k++) {
      const mm = ((tm - 1 + k) % 12) + 1;
      const date = validDate(ty + Math.floor((tm - 1 + k) / 12), mm, +m[1]);
      if (date && date >= todayKey) return date;
    }
    return null;
  }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?$/.exec(text);
  if (m) {
    if (m[3]) return validDate(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
    return nextOccurrence(+m[2], +m[1]);
  }
  const monthIndex = (word: string) => MONTHS_LONG.findIndex((name) => name.toLowerCase().startsWith(word) && word.length >= 3) + 1;
  m = /^(\d{1,2}) ([a-z]+)(?: (\d{4}))?$/.exec(text) ?? null;
  if (m) {
    const month = monthIndex(m[2]);
    if (!month) return null;
    return m[3] ? validDate(+m[3], month, +m[1]) : nextOccurrence(month, +m[1]);
  }
  m = /^([a-z]+) (\d{1,2})(?: (\d{4}))?$/.exec(text);
  if (m) {
    const month = monthIndex(m[1]);
    if (!month) return null;
    return m[3] ? validDate(+m[3], month, +m[2]) : nextOccurrence(month, +m[2]);
  }
  return null;
}

export interface DayLine {
  start: string;
  end: string;
  title: string;
  venue: string | null;
  status: string;
  cancelled: boolean;
  lateMinutes: number;
  leaveBy: string | null;
  /** Not enough time to reach the next programme (the conflict engine's verdict). */
  clash?: boolean;
}

export const TELEGRAM_MAX = 4096;

/** The day's schedule as plain text, one block per executive. */
export function formatDay(dayLabel: string, sections: { executive: string | null; lines: DayLine[] }[]): string {
  const out: string[] = [dayLabel];
  for (const s of sections) {
    out.push("");
    if (s.executive) out.push(s.executive);
    if (s.lines.length === 0) {
      out.push("No programmes.");
      continue;
    }
    for (const l of s.lines) {
      const status = l.cancelled ? `${l.status}, not happening` : l.status;
      out.push(`${l.start}–${l.end}  ${l.title}`);
      out.push(`   ${[l.venue, status].filter(Boolean).join(" · ")}`);
      if (l.lateMinutes > 0) out.push(`   Expected about ${formatDuration(l.lateMinutes)} late`);
      if (l.clash) out.push("   ⚠️ Clash: not enough time to reach the next programme");
      else if (l.leaveBy) out.push(`   Leave by ${l.leaveBy} for the next programme`);
    }
  }
  const text = out.join("\n");
  return text.length <= TELEGRAM_MAX ? text : `${text.slice(0, TELEGRAM_MAX - 40)}\n… (more in the app)`;
}

export const HELP_TEXT = [
  "Executive Suite",
  "",
  "schedule – pick a month, then a date",
  "today – today's programmes",
  "tomorrow – tomorrow's programmes",
  "next – the next programme and when to leave",
  "You can also type a date: 15, 15 Jan, 15/01/2027.",
  "/stop – unlink this chat",
].join("\n");

export const programmeButton = (text: string, verb: ProgrammeVerb, programmeId: string, fromEnd?: Date): InlineButton => ({
  text,
  callback_data: `p:${verb}:${programmeId}${fromEnd ? `:${Math.floor(fromEnd.getTime() / 60_000).toString(36)}` : ""}`,
});

/** Start time has passed and nobody marked it ongoing. `ended`: its end has passed too. */
export function startQuestion(q: { programmeId: string; title: string; executive: string; start: string; venue: string | null; ended: boolean }): { text: string; keyboard: InlineKeyboard } {
  const where = q.venue ? ` at ${q.venue}` : "";
  if (q.ended) {
    return {
      text: `❓ Did “${q.title}”${where} take place? (${q.executive}, ${q.start})`,
      keyboard: { inline_keyboard: [[programmeButton("✅ Yes, it took place", "held", q.programmeId)]] },
    };
  }
  return {
    text: `❓ Has “${q.title}”${where} started? (${q.executive}, planned ${q.start})`,
    keyboard: { inline_keyboard: [[programmeButton("▶️ Started", "start", q.programmeId)]] },
  };
}

/** Ongoing, and its expected end has passed. */
export function finishQuestion(q: { programmeId: string; title: string; executive: string; end: Date }): { text: string; keyboard: InlineKeyboard } {
  return {
    text: `❓ Has “${q.title}” finished? (${q.executive}, expected to end ${formatTime(q.end)})`,
    keyboard: {
      inline_keyboard: [
        [programmeButton("✅ Completed", "done", q.programmeId)],
        // The running-over buttons carry the end shown here, so only the first answer moves it.
        [programmeButton("+15 min", "x15", q.programmeId, q.end), programmeButton("+30 min", "x30", q.programmeId, q.end), programmeButton("+45 min", "x45", q.programmeId, q.end)],
        [programmeButton("Other…", "xoth", q.programmeId, q.end)],
      ],
    },
  };
}

/** Running over by a typed number of minutes: "20", "+20", "20 min". Null if not a plain number. */
export const EXTEND_MIN = 5;
export const EXTEND_MAX = 240;
export function parseMinutes(text: string): number | null {
  const m = /^\s*\+?\s*(\d{1,3})\s*(m|min|mins|minute|minutes)?\s*$/i.exec(text);
  return m ? Number(m[1]) : null;
}

/** What the chat is waiting for: "x:<programme id>:<end tag>" after "Other…". */
export function pendingExtend(pending: string | null): { programmeId: string; fromEnd: Date } | null {
  const m = /^x:([0-9a-f-]{36}):([0-9a-z]{1,10})$/.exec(pending ?? "");
  if (!m || !UUID.test(m[1])) return null;
  const fromEnd = endFromTag(m[2]);
  return fromEnd ? { programmeId: m[1], fromEnd } : null;
}

/** The end a question showed, from its tag (minutes since 1970 in base 36); null if it is not a real time. */
export function endFromTag(tag: string | undefined): Date | null {
  if (!tag) return null;
  const d = new Date(parseInt(tag, 36) * 60_000);
  return Number.isNaN(d.getTime()) ? null : d;
}
