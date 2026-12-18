// A programme's slot, a change of slot and a date-time, in English or Malayalam, for bell alerts.
// Pure, so the worker, Server Actions and tests share it. The English stays word for word what the
// alerts always said ("Fri 11 Dec, 11:30–12:30 (1 h)").

import { fmt, type Locale } from "@/i18n";
import { shortDate, shortDay } from "@/i18n/dates";
import { durationText } from "./issue-text";
import { formatDateTime, formatDay, formatDuration, formatTime, minutesBetween } from "./time";

export interface Slot {
  officialStart: Date;
  officialEnd: Date;
}

/** "1 h 30 min" / "1 മണിക്കൂർ 30 മിനിറ്റ്". */
export const lengthText = (minutes: number, locale: Locale) => (locale === "ml" ? durationText(minutes, "ml") : formatDuration(minutes));

/** "Fri 11 Dec, 11:30–12:30 (1 h)". */
export function slotText(s: Slot, locale: Locale): string {
  const day = locale === "ml" ? shortDay(s.officialStart, "ml") : formatDay(s.officialStart);
  return `${day}, ${formatTime(s.officialStart)}–${formatTime(s.officialEnd)} (${lengthText(minutesBetween(s.officialStart, s.officialEnd), locale)})`;
}

/** "11 Dec 2026, 14:05". */
export const dateTimeText = (d: Date, locale: Locale) => (locale === "ml" ? `${shortDate(d, "ml")}, ${formatTime(d)}` : formatDateTime(d));

/** A venue in a change: null = none chosen; { name: null } = removed since. */
export type VenueName = { name: string | null } | null;

/** What a change of official time or venue moved; either part is left out when it did not change. */
export interface SlotChange {
  slots?: [Slot, Slot];
  venues?: [VenueName, VenueName];
}

export interface ChangeWords {
  fromTo: string;
  venue: string;
  noVenue: string;
  goneVenue: string;
}

/** "from Fri 11 Dec, 09:00–10:00 (1 h) to Fri 11 Dec, 11:30–12:30 (1 h), venue A → B". */
export function changeText(c: SlotChange, w: ChangeWords, locale: Locale): string {
  const time = c.slots ? fmt(w.fromTo, { from: slotText(c.slots[0], locale), to: slotText(c.slots[1], locale) }) : "";
  if (!c.venues) return time;
  const name = (v: VenueName) => (v === null ? w.noVenue : (v.name ?? w.goneVenue));
  return `${time}${time ? ", " : ""}${fmt(w.venue, { from: name(c.venues[0]), to: name(c.venues[1]) })}`;
}
