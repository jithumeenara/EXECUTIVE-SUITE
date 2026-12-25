// Time helpers. The database stores UTC; people see India Standard Time.
// IST is a fixed UTC+05:30 offset with no daylight saving, so conversion is exact.

import { clockWords } from "@/i18n/format";

export const APP_TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET_MIN = 330;
const MS_MIN = 60_000;

function shift(date: Date) {
  return new Date(date.getTime() + IST_OFFSET_MIN * MS_MIN);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-10" for the IST calendar day of `date`. */
export function istDateKey(date: Date): string {
  const d = shift(date);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Value for <input type="datetime-local">: "2026-12-10T09:00" in IST. */
export function toInputDateTime(date: Date | null | undefined): string {
  if (!date) return "";
  const d = shift(date);
  return `${istDateKey(date)}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Value for <input type="date">. */
export function toInputDate(date: Date | null | undefined): string {
  return date ? istDateKey(date) : "";
}

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Parse "2026-12-10T09:00" typed in IST into a UTC Date. Returns null if invalid. */
export function parseISTDateTime(value: string): Date | null {
  const m = DATE_TIME.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const utc = Date.UTC(y, mo - 1, d, h, mi) - IST_OFFSET_MIN * MS_MIN;
  const date = new Date(utc);
  return toInputDateTime(date) === value.trim() ? date : null; // rejects 31 Feb etc.
}

/** Parse "2026-12-10" as a calendar date (stored at 00:00 UTC for @db.Date columns). */
export function parseDateKey(value: string): Date | null {
  const m = DATE_KEY.exec(value.trim());
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return date.toISOString().slice(0, 10) === value.trim() ? date : null;
}

/** Start (inclusive) and end (exclusive) of an IST day, as UTC instants. */
export function istDayRange(dateKey: string): { start: Date; end: Date } {
  const day = parseDateKey(dateKey) ?? parseDateKey(istDateKey(new Date()))!;
  const start = new Date(day.getTime() - IST_OFFSET_MIN * MS_MIN);
  return { start, end: new Date(start.getTime() + 24 * 60 * MS_MIN) };
}

/** IST month range for "2026-12". */
export function istMonthRange(monthKey: string): { start: Date; end: Date; year: number; month: number } {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  const now = shift(new Date());
  const year = m ? Number(m[1]) : now.getUTCFullYear();
  const month = m ? Number(m[2]) - 1 : now.getUTCMonth();
  const start = new Date(Date.UTC(year, month, 1) - IST_OFFSET_MIN * MS_MIN);
  const end = new Date(Date.UTC(year, month + 1, 1) - IST_OFFSET_MIN * MS_MIN);
  return { start, end, year, month };
}

export function todayKey(): string {
  return istDateKey(new Date());
}

export function addDaysKey(dateKey: string, days: number): string {
  const d = parseDateKey(dateKey) ?? parseDateKey(todayKey())!;
  return new Date(d.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

export function minutesBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / MS_MIN);
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * MS_MIN);
}

const timeFmt = new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false });
const dateFmt = new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIME_ZONE, day: "numeric", month: "short", year: "numeric" });
const dayFmt = new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIME_ZONE, weekday: "short", day: "numeric", month: "short" });
const longDayFmt = new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIME_ZONE, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthFmt = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "long", year: "numeric" });

/** "09:30" (24-hour, IST) */
export const formatTime = (d: Date) => timeFmt.format(d);
/** "10 Dec 2026" */
export const formatDate = (d: Date) => dateFmt.format(d);
/** "Thu, 10 Dec" */
export const formatDay = (d: Date) => dayFmt.format(d);
/** "Thursday, 10 December 2026" */
export const formatLongDay = (d: Date) => longDayFmt.format(d);
/** "10 Dec 2026, 9:30 AM" */
export const formatDateTime = (d: Date) => `${formatDate(d)}, ${clockWords(formatTime(d))}`;
/** "December 2026" for a year + 0-based month */
export const formatMonth = (year: number, month: number) => monthFmt.format(new Date(Date.UTC(year, month, 1)));

/** "1 h 05 min", "45 min" */
export function formatDuration(minutes: number): string {
  const sign = minutes < 0 ? "-" : "";
  const m = Math.abs(Math.round(minutes));
  if (m < 60) return `${sign}${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${sign}${h} h ${pad(r)} min` : `${sign}${h} h`;
}

/** Hour of day (0-23) in IST, used for greetings. */
export function istHour(date = new Date()): number {
  return shift(date).getUTCHours();
}
