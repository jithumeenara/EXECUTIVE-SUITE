import { clockWords, dmy } from "@/i18n/format";
import { formatTime, istDateKey } from "./time";

/** A time beside a programme or on the page of a day: on another day its date is said too ("26/12, 11:20 AM"; owner, 26 Dec 2026). */
export function timeOn(d: Date, day: string): string {
  const key = istDateKey(d);
  return `${key === day ? "" : `${dmy(key).slice(0, 5)}, `}${clockWords(formatTime(d))}`;
}
