import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { alertWords } from "@/i18n/alert-messages";
import { fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { at } from "@/lib/alert-due";
import type { CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { PRIVATE, toChoose } from "@/lib/kinds";
import { hasPosition } from "@/lib/on-the-way";
import { assumedEnd, dueAt } from "@/lib/programme-rules";
import { istDateKey, istDayRange, toInputDateTime } from "@/lib/time";
import { visitSlots, type Stop } from "@/lib/visit-slots";
import { actorOf } from "@/lib/current-user";
import { audit } from "@/server/audit";
import { inheritCrew } from "@/server/day-crew";
import { kindRows } from "@/server/kinds";
import { placeRow } from "@/server/places";
import { BUFFER_MIN, clashLines } from "@/server/programme-plan";
import { startOf } from "@/server/stays";

// A stop at one of our works as a programme of the day (owner, 25 Dec 2026). The app suggests where
// it fits; only a person adds it, and no other programme is moved.

type Db = Prisma.TransactionClient;
const LIVE = { status: { in: ["planned", "attended"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };

/** The works that are on this day's programmes already. */
export async function visitedOn(db: Db, day: string): Promise<Set<string>> {
  const { start, end } = istDayRange(day);
  const rows = await db.programme.findMany({ where: { workId: { not: null }, startsAt: { gte: start, lt: end }, ...LIVE }, select: { workId: true } });
  return new Set(rows.map((r) => r.workId!));
}

export interface VisitWork {
  id: string;
  name: string;
  place: string | null;
  latitude: number | null;
  longitude: number | null;
}
export interface VisitSlot {
  /** "HH:MM", IST. */
  at: string;
  after: string | null;
  before: string | null;
}

export const visitWork = (db: Db, id: string): Promise<VisitWork | null> => db.work.findFirst({ where: { id, removedAt: null }, select: { id: true, name: true, place: true, latitude: true, longitude: true } });

/** Where the visit fits into the day, best first. Empty: no free time known, or the work is not on the map. */
export async function visitTimes(work: VisitWork, day: string, now: Date): Promise<VisitSlot[]> {
  if (!hasPosition(work) || day < istDateKey(now)) return [];
  const { start, end } = istDayRange(day);
  const place = { select: { latitude: true, longitude: true } } as const;
  const [rows, from] = await Promise.all([
    prisma.programme.findMany({ where: { startsAt: { gte: start, lt: end }, ...LIVE }, select: { title: true, kind: true, startsAt: true, reachAt: true, endsAt: true, place, trip: { select: { fromPlace: place, legs: { select: { departsAt: true } } } } } }),
    startOf(day),
  ]);
  const spot = (p: { latitude: number | null; longitude: number | null } | null | undefined) => (hasPosition(p) ? { latitude: p.latitude, longitude: p.longitude } : null);
  const stops: Stop[] = rows
    .map((r) => ({
      title: r.title,
      due: dueAt(r),
      until: r.endsAt,
      point: spot(r.place),
      hidden: r.kind === PRIVATE,
      legBefore: !!r.trip?.legs.some((l) => l.departsAt < dueAt(r)),
      legAfter: !!r.trip?.legs.some((l) => l.departsAt >= r.endsAt),
    }))
    .sort((a, b) => a.due.getTime() - b.due.getTime());
  const first = rows.sort((a, b) => dueAt(a).getTime() - dueAt(b).getTime())[0];
  const slots = visitSlots({ work: spot(work)!, stops, from: spot(first?.trip?.fromPlace ?? from?.place), now, opens: at(day, "07:00"), closes: at(day, "21:00"), buffer: BUFFER_MIN });
  return slots.map((s) => ({ at: toInputDateTime(s.start).slice(11, 16), after: s.after, before: s.before }));
}

export const visitName = (work: string, locale: Locale) => fmt(alertWords(locale).visit.name, { work }).slice(0, 200);

/** Adds the visit from Telegram, once. "clash": the day has changed since the time was offered. */
export async function addVisit(by: CurrentUser, work: VisitWork, day: string, hhmm: string, now = new Date()): Promise<{ ok: true; id: string } | { ok: false; why: "already" | "clash" }> {
  if (!(await visitTimes(work, day, now)).some((s) => s.at === hhmm)) return { ok: false, why: (await visitedOn(prisma, day)).has(work.id) ? "already" : "clash" };
  const locale: Locale = by.locale === "en" ? "en" : "ml";
  const kinds = toChoose(await kindRows()).filter((k) => k !== PRIVATE);
  const kind = kinds.includes("official") ? "official" : (kinds[0] ?? "official");
  const startsAt = at(day, hhmm);
  const endsAt = assumedEnd(startsAt, null);
  const title = visitName(work.name, locale);
  return prisma.$transaction(async (tx) => {
    // The same lock as the programme form: a double tap or two people add it once.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"programme-day:" + day}))`;
    if ((await visitedOn(tx, day)).has(work.id)) return { ok: false as const, why: "already" as const };
    const placeId = await placeRow(tx, { name: (work.place ?? work.name).slice(0, 300), latitude: work.latitude, longitude: work.longitude, googlePlaceId: null, address: null, typed: true }, by.id);
    if ((await clashLines(tx, { id: "00000000-0000-0000-0000-000000000000", title, startsAt, reachAt: null, endsAt, placeId }, locale)).length) return { ok: false as const, why: "clash" as const };
    const row = await tx.programme.create({ data: { kind, title, placeId, startsAt, endsAt, workId: work.id, createdById: by.id, updatedById: by.id }, select: { id: true } });
    await inheritCrew(tx, by, { id: row.id, title, kind, startsAt });
    await audit(tx, actorOf(by), "telegram", { action: "programme.create", entityType: "programme", entityId: row.id, summary: `Programme added: ${title}, ${day} ${hhmm}`, after: { kind, title, date: day, start: hhmm, place: work.place ?? work.name } });
    return { ok: true as const, id: row.id };
  });
}
