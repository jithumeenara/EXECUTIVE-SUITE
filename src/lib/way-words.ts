import type { Dictionary } from "@/i18n/dictionaries/en";
import { clockWords, fmt, minutesText } from "@/i18n/format";
import { formatTime } from "@/lib/time";
import type { Break } from "@/lib/trip-break";
import { timeOn } from "@/lib/when-words";
import type { OnWay } from "@/server/on-way-here";

type From = "programme" | "place" | "home" | "office" | "away";

/** "From home", "From Library day", "From a private programme". */
export function fromWords(t: Dictionary, from: From, name: string | null): string | null {
  // A home or office with a name of its own is said by that name, never by its address.
  if (from === "home" && !name) return t.trip.fromHome;
  if (from === "office" && !name) return t.trip.fromOffice;
  if (from === "programme") return fmt(t.trip.fromProgramme, { title: name ?? t.trip.privateOne });
  return name ? fmt(t.trip.fromPlace, { place: name }) : null;
}

/** "Meal, 30 min, Aryaas", or "Break: 45 min" once they really took one. */
export function pauseWords(t: Dictionary, b: Break | null): string | null {
  if (!b) return null;
  const w = t.pause;
  if (b.taken) return fmt(w.taken, { time: minutesText(b.taken, t.trip) });
  const kind = w.kinds[b.kind as keyof typeof w.kinds] ?? w.kinds.rest;
  const line = fmt(b.place ? w.lineAt : w.line, { kind, time: minutesText(b.minutes ?? 0, t.trip), place: b.place ?? "" });
  return b.onWay ? line : fmt(w.lineBefore, { line });
}

/** What the break they are in is for: "Tea break", or the words somebody wrote. */
export const breakName = (t: Dictionary, b: Pick<Break, "now" | "words">): string => (b.now === "other" && b.words ? b.words : (t.pause.nowKinds[b.now as keyof typeof t.pause.nowKinds] ?? t.pause.nowKinds.other));

/** "Tea break, until 6:18 PM", while they are in one. */
export const breakOn = (t: Dictionary, b: Break, day: string): string => fmt(t.pause.whatUntil, { what: breakName(t, b), time: timeOn(b.until!, day) });

/** "About 12 km left (14 min) · seen at 6:12 PM". */
export function leftWords(t: Dictionary, w: OnWay): string | null {
  if (!w.left) return null;
  const far = w.left.km < 1 ? t.pause.leftSoon : `${fmt(t.pause.left, { km: w.left.km })} (${minutesText(w.left.minutes, t.trip)})`;
  return `${far} · ${fmt(t.pause.seenAt, { time: clockWords(formatTime(w.seenAt)) })}`;
}

/** "9 km · about 20 min", or null when it is not known. */
export function sizeWords(t: Dictionary, w: { minutes: number | null; km: number | null; own: boolean }): string | null {
  if (w.minutes === null) return null;
  const time = minutesText(w.minutes, t.trip);
  return w.km ? fmt(w.own ? t.trip.kmOwn : t.trip.kmAbout, { km: w.km, time }) : fmt(w.own ? t.trip.own : t.trip.about, { time });
}
