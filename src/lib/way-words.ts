import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt, minutesText } from "@/i18n/format";

type From = "programme" | "place" | "home" | "office" | "away";

/** "From home", "From Library day", "From a private programme". */
export function fromWords(t: Dictionary, from: From, name: string | null): string | null {
  // A home or office with a name of its own is said by that name, never by its address.
  if (from === "home" && !name) return t.trip.fromHome;
  if (from === "office" && !name) return t.trip.fromOffice;
  if (from === "programme") return fmt(t.trip.fromProgramme, { title: name ?? t.trip.privateOne });
  return name ? fmt(t.trip.fromPlace, { place: name }) : null;
}

/** "9 km · about 20 min", or null when it is not known. */
export function sizeWords(t: Dictionary, w: { minutes: number | null; km: number | null; own: boolean }): string | null {
  if (w.minutes === null) return null;
  const time = minutesText(w.minutes, t.trip);
  return w.km ? fmt(w.own ? t.trip.kmOwn : t.trip.kmAbout, { km: w.km, time }) : fmt(w.own ? t.trip.own : t.trip.about, { time });
}
