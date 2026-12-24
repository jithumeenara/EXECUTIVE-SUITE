// Small word helpers that work on both sides (server and browser).

/** Puts values into "{name}" places: fmt("{n} left", { n: 3 }). */
export function fmt(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (all, key: string) => (key in values ? String(values[key]) : all));
}

/** "18:05" → "6:05" (12-hour clock, the part of the day is shown beside it). */
export function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")}`;
}

export type DayPart = "morning" | "noon" | "evening" | "night";

/** Part of the day for a 24-hour time, as the prototypes count it. */
export function dayPart(hhmm: string): DayPart {
  const h = Number(hhmm.slice(0, 2));
  return h < 12 ? "morning" : h < 16 ? "noon" : h < 19 ? "evening" : "night";
}

/** "2025-06-01" → "01/06/2025" (the app's date style). */
export function dmy(key: string): string {
  const [y, m, d] = key.split("-");
  return y && m && d ? `${d}/${m}/${y}` : key;
}

interface Units {
  year: string;
  years: string;
  month: string;
  months: string;
  day: string;
  days: string;
}

/** "3 years 5 months"; days only when less than a month is left. */
export function spanText(span: { years: number; months: number; days: number }, u: Units): string {
  const part = (n: number, one: string, many: string) => (n === 1 ? one : fmt(many, { n }));
  const out: string[] = [];
  if (span.years) out.push(part(span.years, u.year, u.years));
  if (span.months) out.push(part(span.months, u.month, u.months));
  if (!out.length) out.push(part(span.days, u.day, u.days));
  return out.join(" ");
}

/** A time as people say it: "10:00 am" in English, "രാവിലെ 10:00" in Malayalam. */
export function clockWords(hhmm: string, locale: string, w: { am: string; pm: string; parts: Record<DayPart, string> }): string {
  if (locale === "ml") return `${w.parts[dayPart(hhmm)]} ${clock12(hhmm)}`;
  return `${clock12(hhmm)} ${Number(hhmm.slice(0, 2)) < 12 ? w.am : w.pm}`;
}

/** "50 minutes", "1 hour 10 minutes" in the person's words. */
export function minutesText(n: number, w: { min: string; hr: string; hrMin: string }): string {
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (!h) return fmt(w.min, { n: m });
  return m ? fmt(w.hrMin, { h, m }) : fmt(w.hr, { h });
}
