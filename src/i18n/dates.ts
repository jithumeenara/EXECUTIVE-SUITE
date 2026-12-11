// Dates in the chosen language (IST). Malayalam uses the ml-IN calendar words (ഡിസംബർ, വെള്ളി).
import type { Locale } from "./index";

const TZ = "Asia/Kolkata";
const tag = (l: Locale) => (l === "ml" ? "ml-IN" : "en-IN");
const cache = new Map<string, Intl.DateTimeFormat>();
function f(l: Locale, key: string, opts: Intl.DateTimeFormatOptions) {
  const k = `${l}:${key}`;
  let v = cache.get(k);
  if (!v) cache.set(k, (v = new Intl.DateTimeFormat(tag(l), opts)));
  return v;
}

/** "Friday, 11 December 2026" / "2026 ഡിസംബർ 11, വെള്ളിയാഴ്ച" */
export const longDay = (d: Date, l: Locale) => f(l, "long", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
/** "Fri, 11 Dec" */
export const shortDay = (d: Date, l: Locale) => f(l, "short", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(d);
/** "December 2026" */
export const monthName = (year: number, month: number, l: Locale) => f(l, "month", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(year, month, 1)));
/** "Fri" */
export const weekdayShort = (d: Date, l: Locale) => f(l, "wd", { timeZone: TZ, weekday: "short" }).format(d);
/** Monday-first short weekday names. */
export const weekdayNames = (l: Locale) => Array.from({ length: 7 }, (_, i) => f(l, "wdu", { timeZone: "UTC", weekday: "short" }).format(new Date(Date.UTC(2024, 0, 1 + i))));
/** "11 Dec 2026" */
export const shortDate = (d: Date, l: Locale) => f(l, "sd", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }).format(d);
