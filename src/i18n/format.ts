// Small word helpers that work on both sides (server and browser).

/** Puts values into "{name}" places: fmt("{n} left", { n: 3 }). */
export function fmt(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (all, key: string) => (key in values ? String(values[key]) : all));
}

/** "18:05" → "6:05"; "AM" or "PM" stands beside it (halfDay). */
export function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")}`;
}

export const halfDay = (hhmm: string): "AM" | "PM" => (Number(hhmm.slice(0, 2)) < 12 ? "AM" : "PM");

/** A time as it is shown everywhere, in both languages (owner, 25 Dec 2026): "6:05 PM". */
export const clockWords = (hhmm: string): string => `${clock12(hhmm)} ${halfDay(hhmm)}`;

/** What was typed into a time field: "6:05 PM", "6 pm", "6.05pm" or "18:05"; null when it is no time. */
export function readClock(typed: string): string | null {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?\s*(?:m\.?)?$/i.exec(typed.trim());
  if (!m || (!m[2] && !m[3])) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (min > 59 || h > 23) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3].toLowerCase() === "p" ? 12 : 0);
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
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

/** "50 minutes", "1 hour 10 minutes" in the person's words. */
export function minutesText(n: number, w: { min: string; hr: string; hrMin: string }): string {
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (!h) return fmt(w.min, { n: m });
  return m ? fmt(w.hrMin, { h, m }) : fmt(w.hr, { h });
}
