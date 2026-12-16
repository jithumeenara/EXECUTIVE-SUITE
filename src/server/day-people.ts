import "server-only";
import { prisma } from "@/lib/db";
import { personKey, type PersonTimes } from "@/lib/day-people";
import { addDaysKey, parseDateKey } from "@/lib/time";
import { dictionaryFor } from "@/i18n/server";
import type { Locale } from "@/i18n";
import type { Role } from "@/lib/permissions";
import { CATEGORY_SELECT, categoryView } from "@/server/staff-categories";

// Who goes with an executive on one day (day_people). The caller has checked that the person may see
// this executive. Names and categories only: no phone numbers leave this file.

export interface DayPersonView extends PersonTimes {
  name: string;
  /** Cannot be chosen any more (not working here, account blocked or no longer this executive's PA). */
  gone: boolean;
}

export interface PersonOption {
  key: string;
  name: string;
  what: string;
}

/** Look back this far for "the same people as last time". */
const SUGGEST_DAYS = 14;

/**
 * Everybody who can be put on this executive's day: the Admins (Lead PA), the executive's own PAs and
 * all working staff. Somebody with a staff row is listed once, by that row.
 */
export async function dayPeopleOptions(executiveId: string, locale: Locale): Promise<PersonOption[]> {
  const [accounts, staff] = await Promise.all([
    prisma.user.findMany({
      where: {
        deletedAt: null,
        staffMember: null,
        AND: [{ OR: [{ banned: false }, { banned: null }] }, { OR: [{ role: "admin" }, { role: "pa", paAssignments: { some: { executiveId } } }] }],
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, role: true },
    }),
    prisma.driver.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, isDriver: true, category: { select: CATEGORY_SELECT } } }),
  ]);
  const t = dictionaryFor(locale);
  return [
    ...accounts.map((a) => ({ key: personKey({ userId: a.id, driverId: null }), name: a.name, what: t.roles[a.role as Role] })),
    ...staff.map((s) => ({ key: personKey({ userId: null, driverId: s.id }), name: s.name, what: s.category ? categoryView(s.category, locale).label : s.isDriver ? t.day.driver : "" })),
  ];
}

const SELECT = { userId: true, driverId: true, startsAt: true, endsAt: true, user: { select: { name: true } }, driver: { select: { name: true } } } as const;

/** The people of one day: the whole day first, then by the time they join. */
async function stored(executiveId: string, date: string) {
  const rows = await prisma.dayPerson.findMany({ where: { executiveId, date: parseDateKey(date)! }, select: SELECT });
  return rows
    .map((r) => ({ key: personKey(r), from: r.startsAt, until: r.endsAt, name: r.driver?.name ?? r.user?.name ?? "" }))
    .sort((a, b) => (a.from?.getTime() ?? 0) - (b.from?.getTime() ?? 0) || a.name.localeCompare(b.name));
}

export interface DayPeople {
  people: DayPersonView[];
  options: PersonOption[];
  /** Nobody chosen yet: the people of the last day that had some, to start from. Not saved. */
  suggested: { date: string; keys: string[] } | null;
}

export async function getDayPeople(executiveId: string, date: string, locale: Locale): Promise<DayPeople> {
  const [rows, options] = await Promise.all([stored(executiveId, date), dayPeopleOptions(executiveId, locale)]);
  const usable = new Set(options.map((o) => o.key));
  const people = rows.map((r) => ({ ...r, gone: !usable.has(r.key) }));
  let suggested: DayPeople["suggested"] = null;
  if (people.length === 0) {
    const last = await prisma.dayPerson.findFirst({
      where: { executiveId, date: { lt: parseDateKey(date)!, gte: parseDateKey(addDaysKey(date, -SUGGEST_DAYS))! } },
      orderBy: { date: "desc" },
      select: { date: true },
    });
    if (last) {
      const lastKey = last.date.toISOString().slice(0, 10);
      const keys = (await stored(executiveId, lastKey)).map((r) => r.key).filter((k) => usable.has(k));
      if (keys.length > 0) suggested = { date: lastKey, keys };
    }
  }
  return { people, options, suggested };
}
