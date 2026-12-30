// The whole schedule of a day or a month as one Telegram message, and reading what somebody asks
// for in words ("schedule", "ഷെഡ്യൂൾ", "25/12/2026"). Pure. A private programme is only "not free".
import { alertWords } from "@/i18n/alert-messages";
import { clockWords, dmy, fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { maskPhones } from "./mask-phones";
import { b, esc } from "./tg-html";
import { addDaysKey, parseDateKey } from "./time";

export interface SheetRow {
  /** "HH:MM", IST. */
  start: string;
  reach: string | null;
  /** When to leave for it, "HH:MM", on another day "YYYY-MM-DDTHH:MM"; null when that is not known. */
  leave: string | null;
  /** null: a private programme. */
  title: string | null;
  place: string | null;
  /** A flight or train: `title` says from where to where. */
  leg?: { mode: "flight" | "train"; carrier: string | null; /** "HH:MM" of the same day, else null. */ arrives: string | null };
}

/** The time the sheet goes out when nothing else is set (IST). */
export const SHEET_TIME = "07:00";
export const readSheetTime = (v: string | null | undefined): string => (v && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : SHEET_TIME);

const one = (s: string, max = 160) => {
  const x = maskPhones(s.replace(/\s+/g, " ").trim());
  return x.length > max ? `${x.slice(0, max - 1)}…` : x;
};

/** The rows as an alert keeps them: one text, so that a change is seen at once. */
export const packRows = (rows: readonly SheetRow[]) => JSON.stringify(rows);
export function unpackRows(v: unknown): SheetRow[] {
  if (typeof v !== "string") return [];
  try {
    const x: unknown = JSON.parse(v);
    return Array.isArray(x) ? (x as SheetRow[]).filter((r) => r && typeof r.start === "string") : [];
  } catch {
    return [];
  }
}

const weekday = (day: string, locale: Locale) => new Intl.DateTimeFormat(locale === "ml" ? "ml-IN" : "en-IN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
export const dayTitle = (day: string, locale: Locale) => `${dmy(day)}, ${weekday(day, locale)}`;

const leaveWords = (v: string) => (v.length > 5 ? `${dmy(v.slice(0, 10)).slice(0, 5)}, ${clockWords(v.slice(11, 16))}` : clockWords(v));

/** More on one day than a message holds: the rest is in the app. */
const DAY_MOST = 12;

/** Between two programmes. */
const BETWEEN = "┈┈┈┈┈┈┈┈";
/** A day's lines stay under this, so that one message holds them. */
const MOST_CHARS = 3400;

/** One programme: one fact a line, the title bold. */
function block(r: SheetRow, locale: Locale): string[] {
  const w = alertWords(locale).sheet;
  const at = clockWords(r.start);
  const head = r.title === null ? `🔒 ${at} · ${esc(w.private)}` : r.leg ? `${r.leg.mode === "train" ? "🚆" : "✈️"} ${at} · ${b(`${w.legs[r.leg.mode] ?? ""}${r.leg.carrier ? ` ${one(r.leg.carrier, 40)}` : ""}: ${one(r.title)}`)}` : `🕒 ${at} · ${b(one(r.title))}`;
  return [
    head,
    ...(r.title !== null && !r.leg && r.place ? [`📍 ${esc(one(r.place, 100))}`] : []),
    ...(r.reach && r.reach !== r.start ? [`⏱ ${esc(fmt(w.reach, { time: clockWords(r.reach) }))}`] : []),
    ...(r.leave ? [`🚗 ${esc(fmt(w.leave, { time: leaveWords(r.leave) }))}`] : []),
    ...(r.leg?.arrives ? [`🛬 ${esc(fmt(w.arrives, { time: clockWords(r.leg.arrives) }))}`] : []),
  ];
}

/** The lines of one day (HTML, escaped). `outside`: somebody without a login, who hears nothing of a private programme. */
export function sheetLines(rows: readonly SheetRow[], locale: Locale, outside: boolean): string[] {
  const w = alertWords(locale).sheet;
  const shown = outside ? rows.filter((r) => r.title !== null) : rows;
  if (!shown.length) return [esc(w.none)];
  const out: string[] = [];
  let used = 0;
  let n = 0;
  // Whole programmes only: a message is never cut inside one.
  for (const r of shown.slice(0, DAY_MOST)) {
    const lines = [...(n ? [BETWEEN] : []), ...block(r, locale)];
    const size = lines.join("\n").length + 1;
    if (n && used + size > MOST_CHARS) break;
    out.push(...lines);
    used += size;
    n++;
  }
  return [...out, ...(shown.length > n ? ["", esc(w.rest)] : [])];
}

/** One day, asked for in the chat. */
export const dayText = (day: string, rows: readonly SheetRow[], locale: Locale, outside: boolean) => [`🗓 ${b(dayTitle(day, locale))}`, "", ...sheetLines(rows, locale, outside)].join("\n");

const PART = 3500;
const PARTS = 6;
/** A month: only the days with something on them, in as many messages as Telegram needs. */
export function monthText(month: string, days: readonly { day: string; rows: readonly SheetRow[] }[], locale: Locale): string[] {
  const w = alertWords(locale).sheet;
  const busy = days.filter((d) => d.rows.length);
  const head = b(fmt(w.month, { month: `${month.slice(5)}/${month.slice(0, 4)}` }));
  if (!busy.length) return [`${head}\n\n${esc(w.monthNone)}`];
  const out: string[] = [];
  let text = head;
  for (const d of busy) {
    const head = `🗓 ${b(dayTitle(d.day, locale))}`;
    // A programme's two lines stay in one message; a line between days.
    const blocks = [head, ...d.rows.map((r) => (r.title === null ? `🔒 ${clockWords(r.start)} · ${esc(w.private)}` : [`🕒 ${clockWords(r.start)} · ${b(one(r.title, 100))}`, ...(r.place ? [`📍 ${esc(one(r.place, 60))}`] : [])].join("\n")))];
    let first = true;
    for (const l of blocks) {
      const sep = first ? `\n${BETWEEN}\n` : "\n";
      if (text.length + l.length + sep.length > PART) {
        out.push(text);
        text = l;
      } else text += `${sep}${l}`;
      first = false;
    }
  }
  out.push(text);
  return out.length > PARTS ? [...out.slice(0, PARTS), esc(w.rest)] : out;
}

export type Asked = { type: "ask" } | { type: "day"; day: string } | { type: "badDate" } | null;

const SCHEDULE = /^\/?(schedule|schedules|shedule|schedul|programme|programmes|program|programs|ഷെഡ്യൂൾ|ഷെഡ്യൂള്‍|ഷെഡ്യൂള്|ഷെഡ്യൂളുകൾ|പരിപാടി|പരിപാടികൾ|പരിപാടികള്‍)(@\w+)?[?.!]*$/iu;
const TODAY = /^\/?(today|ഇന്ന്|ഇന്നത്തെ ഷെഡ്യൂൾ|today'?s schedule)[?.!]*$/iu;
const TOMORROW = /^\/?(tomorrow|നാളെ|നാളത്തെ ഷെഡ്യൂൾ|tomorrow'?s schedule)[?.!]*$/iu;

/** What a plain message asks for; null when it is not about the schedule. */
export function readAsked(raw: string, today: string): Asked {
  if (raw.length > 60) return null;
  const text = raw
    .normalize("NFC")
    .replace(/[​‌﻿]/g, "")
    .replace(/[൦-൯]/g, (c) => String(c.charCodeAt(0) - 0x0d66))
    .replace(/\s+/g, " ")
    .trim();
  if (SCHEDULE.test(text)) return { type: "ask" };
  if (TODAY.test(text)) return { type: "day", day: today };
  if (TOMORROW.test(text)) return { type: "day", day: addDaysKey(today, 1) };
  // 25/12/2026, 25-12-26, 25.12, or 2026-12-25.
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const own = /^(\d{1,2})\s?[/.-]\s?(\d{1,2})(?:\s?[/.-]\s?(\d{4}|\d{2}))?$/.exec(text);
  if (!iso && !own) return null;
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : [own![3] ? (own![3].length === 2 ? `20${own![3]}` : own![3]) : today.slice(0, 4), own![2], own![1]];
  const key = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return parseDateKey(key) && Number(y) >= 2000 && Number(y) <= 2100 ? { type: "day", day: key } : { type: "badDate" };
}
