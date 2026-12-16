import { addDaysKey, parseDateKey, parseISTDateTime, toInputDateTime } from "./time";

// Who goes with the executive on one day (pure, shared by the popup and the server). A person is
// "u:<account id>" or "d:<staff row id>"; no times means the whole day.

/** More than this on one day is a mistake. */
export const MAX_PEOPLE = 20;

/** Days that can be filled in: what happened up to a year ago, and the coming year. */
const DAYS = 366;

export const canFillDay = (date: string, today: string) =>
  parseDateKey(date) !== null && date === date.trim() && date >= addDaysKey(today, -DAYS) && date <= addDaysKey(today, DAYS);

export interface PersonTimes {
  key: string;
  from: Date | null;
  until: Date | null;
}

export const personKey = (p: { userId: string | null; driverId: string | null }) => (p.driverId ? `d:${p.driverId}` : `u:${p.userId}`);

export function readPersonKey(key: string): { userId: string | null; driverId: string | null } | null {
  if (/^d:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(key)) return { driverId: key.slice(2), userId: null };
  if (/^u:[\w-]{1,64}$/.test(key)) return { userId: key.slice(2), driverId: null };
  return null;
}

/** "14:00" on that IST day; "" is null (the whole day on that side); anything else is undefined. */
function clock(dateKey: string, value: string): Date | null | undefined {
  const v = value.trim();
  return v === "" ? null : (parseISTDateTime(`${dateKey}T${v}`) ?? undefined);
}

/** What the popup sends → rows, or the person whose times cannot be right. */
export function readPeople(dateKey: string, rows: { key: string; from: string; until: string }[]): { people: PersonTimes[] } | { wrong: string } {
  const people = new Map<string, PersonTimes>();
  for (const r of rows) {
    const from = clock(dateKey, r.from);
    // Until 00:00 is the end of this day: the next midnight.
    const until = r.until.trim() === "00:00" ? clock(addDaysKey(dateKey, 1), "00:00") : clock(dateKey, r.until);
    if (from === undefined || until === undefined || (from && until && until <= from)) return { wrong: r.key };
    people.set(r.key, { key: r.key, from, until });
  }
  return { people: [...people.values()] };
}

/** The same people with the same times give the same text, in any order: sent back by the popup, so a change by somebody else is seen. */
export const peopleKey = (people: PersonTimes[]) =>
  people
    .map((p) => `${p.key}/${toInputDateTime(p.from)}/${toInputDateTime(p.until)}`)
    .sort()
    .join(" ");
