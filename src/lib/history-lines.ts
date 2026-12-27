import type { Dictionary } from "@/i18n/dictionaries/en";
import { clockWords, dmy, fmt } from "@/i18n/format";
import { formatDateTime } from "@/lib/time";

// One entry of the change history in the reader's language: what was done, and the old and new
// value of each field it changed. Pure. Fields without a name in the dictionary are left out (ids
// and other inside values never reach the page).

export interface HistoryEntry {
  action: string;
  before: unknown;
  after: unknown;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** The log keeps an id, or only that there was something: the field is named, no value is shown. */
const NAME_ONLY = new Set(["description", "note", "phone", "position", "file", "ticket", "pickup", "categoryId", "responsibleId", "driverId", "vehicleId", "people", "fromPlaceId"]);
const isEmpty = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

export function historyLines(e: HistoryEntry, t: Dictionary): { title: string; lines: string[] } {
  const w = t.itemHistory;
  const pick = (words: object, v: unknown) => (Object.hasOwn(words, String(v)) ? (words as Record<string, string>)[String(v)] : String(v));
  const word = (key: string, v: unknown): string => {
    if (isEmpty(v)) return "–";
    if (key === "kind") return pick(t.prog.kinds, v);
    if (key === "status") return pick(w.statuses, v);
    if (key === "area") return pick(t.work.areas, v);
    if (key === "mode") return pick(t.trip.modes, v);
    if (key === "pauseFor") return pick(t.pause.kinds, v);
    if (key === "pauseWhen") return pick({ onWay: t.pause.onWay, before: t.pause.before }, v);
    if (typeof v !== "string") return String(v);
    if (/^\d{4}-\d\d-\d\d$/.test(v)) return dmy(v);
    if (/^\d\d:\d\d$/.test(v)) return clockWords(v);
    return /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) ? formatDateTime(new Date(v)) : v;
  };
  const before = isObject(e.before) ? e.before : {};
  const after = isObject(e.after) ? e.after : {};
  const gone = Object.keys(after).length === 0;
  const lines: string[] = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!Object.hasOwn(w.fields, key)) continue;
    const name = pick(w.fields, key);
    const [a, b] = [before[key], after[key]];
    if (isEmpty(a) && isEmpty(b)) continue;
    // A description or note that changed is "…" on both sides.
    if (NAME_ONLY.has(key)) {
      if (JSON.stringify(a) !== JSON.stringify(b) || typeof a === "string") lines.push(name);
    } else if (gone) lines.push(`${name}: ${word(key, a)}`);
    else if (!(key in before)) lines.push(`${name}: ${word(key, b)}`);
    else if (a !== b) lines.push(fmt(w.fromTo, { field: name, a: word(key, a), b: word(key, b) }));
  }
  return { title: Object.hasOwn(w.actions, e.action) ? pick(w.actions, e.action) : w.changed, lines };
}
