import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { alertWords } from "@/i18n/alert-messages";
import { fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { at } from "@/lib/alert-due";
import type { CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { PRIVATE, toChoose } from "@/lib/kinds";
import { hasPosition, onTheWayKey, placeWords, readWayFacts, wayFacts, type WayFacts } from "@/lib/on-the-way";
import { dueAt, VISIT_MINUTES, visitEnd } from "@/lib/programme-rules";
import { istDateKey, istDayRange, toInputDateTime } from "@/lib/time";
import { visitSlots, type Stop } from "@/lib/visit-slots";
import { actorOf } from "@/lib/current-user";
import { loginId, personId, type Doer } from "@/server/alert-settle";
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
  /** "HH:MM", IST: from when, and until when they have to go on. */
  at: string;
  until: string;
  after: string | null;
  before: string | null;
}

export const visitWork = async (db: Db, id: string): Promise<VisitWork | null> => {
  const w = await db.work.findFirst({ where: { id, removedAt: null }, select: { id: true, name: true, place: true, latitude: true, longitude: true } });
  return w && { ...w, place: placeWords(w.place) };
};

/** When the flights and trains of a day leave, whatever programme they hang on. */
export const ticketsOf = async (day: string): Promise<Date[]> => {
  const { start, end } = istDayRange(day);
  return (await prisma.tripLeg.findMany({ where: { cancelledAt: null, mode: { in: ["flight", "train"] }, departsAt: { gte: start, lt: end } }, orderBy: { departsAt: "asc" }, select: { departsAt: true }, take: 100 })).map((l) => l.departsAt);
};
/** The day's programmes read once: where a stop at a work fits, best first. Empty: no free time known, or the work is not on the map. */
export async function dayRoom(day: string, now: Date): Promise<(work: { latitude: number | null; longitude: number | null }) => VisitSlot[]> {
  if (day < istDateKey(now)) return () => [];
  const { start, end } = istDayRange(day);
  const place = { select: { latitude: true, longitude: true } } as const;
  const [rows, from, tickets] = await Promise.all([
    prisma.programme.findMany({ where: { startsAt: { gte: start, lt: end }, ...LIVE }, select: { title: true, kind: true, startsAt: true, reachAt: true, endsAt: true, overAt: true, place, trip: { select: { fromPlace: place, breakMinutes: true, breakTaken: true, breakOnWay: true, legs: { select: { departsAt: true } } } } } }),
    startOf(day),
    ticketsOf(day),
  ]);
  const spot = (p: { latitude: number | null; longitude: number | null } | null | undefined) => (hasPosition(p) ? { latitude: p.latitude, longitude: p.longitude } : null);
  const stops: Stop[] = rows
    .map((r) => ({
      title: r.title,
      due: dueAt(r),
      until: r.overAt ?? r.endsAt,
      point: spot(r.place),
      hidden: r.kind === PRIVATE,
      legBefore: !!r.trip?.legs.some((l) => l.departsAt < dueAt(r)),
      legAfter: !!r.trip?.legs.some((l) => l.departsAt >= r.endsAt),
      pause: r.trip?.breakOnWay && r.trip.breakTaken === null ? (r.trip.breakMinutes ?? 0) : 0,
    }))
    .sort((a, b) => a.due.getTime() - b.due.getTime());
  // Whatever the ticket hangs on: another programme, or none.
  for (const t of tickets) {
    const next = stops.find((s) => s.due > t);
    if (next) next.legBefore = true;
    else if (stops.length) stops[stops.length - 1].legAfter = true;
  }
  const first = [...rows].sort((a, b) => dueAt(a).getTime() - dueAt(b).getTime())[0];
  const starts = spot(first?.trip?.fromPlace ?? from?.place);
  return (work) => {
    const w = spot(work);
    if (!w) return [];
    return visitSlots({ work: w, stops, from: starts, now, opens: at(day, "07:00"), closes: at(day, "21:00"), buffer: BUFFER_MIN }).map((s) => ({ at: hm(s.start), until: hm(s.until), after: s.after, before: s.before }));
  };
}
const hm = (d: Date) => toInputDateTime(d).slice(11, 16);
export const visitTimes = async (work: VisitWork, day: string, now: Date): Promise<VisitSlot[]> => (await dayRoom(day, now))(work);

/** Does a stop that begins then fit? The first minutes of a free time may have passed since it was offered. */
const fits = (slots: readonly VisitSlot[], hhmm: string, day: string) => slots.some((s) => hhmm >= s.at && at(day, hhmm).getTime() + VISIT_MINUTES * 60_000 <= at(day, s.until).getTime());

/** "Not this one" about a work, for one day. */
const skipKey = (day: string, workId: string) => `skip:${day}:${workId}`;
/** Works not to be offered for this day: on its programmes already, or "not this one" was said. */
export async function notOffered(db: Db, day: string): Promise<Set<string>> {
  const [on, off] = await Promise.all([visitedOn(db, day), db.visitNote.findMany({ where: { key: { startsWith: `skip:${day}:` } }, select: { key: true } })]);
  return new Set([...on, ...off.map((x) => x.key.slice(`skip:${day}:`.length))]);
}

/** The work leaves the open message about that day's way; with the last one the message is settled. */
async function takeOffWay(tx: Db, day: string, workId: string, d: Doer, answer: "no" | "did") {
  const [a] = await tx.$queryRaw<{ id: string; facts: WayFacts }[]>`SELECT "id", "facts" FROM "alerts" WHERE "key" = ${onTheWayKey(day)} AND "state" = 'open' FOR UPDATE`;
  if (!a) return;
  const works = readWayFacts(a.facts).filter((x) => x.id !== workId);
  if (works.length) await tx.alert.update({ where: { id: a.id }, data: { facts: wayFacts(day, works, Number(a.facts.more) || 0) as Prisma.InputJsonObject } });
  else await tx.alert.update({ where: { id: a.id }, data: { state: "answered", answer, answeredAt: new Date(), answeredById: loginId(d), answeredByPersonId: personId(d), answeredName: d.actor.name.slice(0, 200), answeredVia: d.via } });
}

/** "Not this one": it is not offered for that day any more. False: no such work, or not a day that comes. */
export async function skipVisit(d: Doer, workId: string, day: string): Promise<boolean> {
  if (day < istDateKey(new Date())) return false;
  return prisma.$transaction(async (tx) => {
    const key = skipKey(day, workId);
    const work = await visitWork(tx, workId);
    if (!work) return false;
    // Only what the message of that day offers can be left out.
    const [open] = await tx.$queryRaw<{ facts: WayFacts }[]>`SELECT "facts" FROM "alerts" WHERE "key" = ${onTheWayKey(day)} AND "state" = 'open'`;
    if (!open || !readWayFacts(open.facts).some((x) => x.id === workId)) return true;
    const { count } = await tx.visitNote.createMany({ data: [{ key, answer: "no", byId: loginId(d), at: new Date() }], skipDuplicates: true });
    if (count) await audit(tx, d.actor, d.via, { action: "work.skipped", entityType: "work", entityId: workId, summary: `No stop at ${work.name} on ${day}` });
    await takeOffWay(tx, day, workId, d, "no");
    return true;
  });
}

export const visitName = (work: string, locale: Locale) => fmt(alertWords(locale).visit.name, { work }).slice(0, 200);

/** Adds the visit with one tap, once. "clash": the day has changed since the time was offered. */
export async function addVisit(by: CurrentUser, work: VisitWork, day: string, hhmm: string, via: Doer["via"], now = new Date()): Promise<{ ok: true; id: string } | { ok: false; why: "already" | "clash" }> {
  if (!fits(await visitTimes(work, day, now), hhmm, day)) return { ok: false, why: (await visitedOn(prisma, day)).has(work.id) ? "already" : "clash" };
  const locale: Locale = by.locale === "en" ? "en" : "ml";
  const kinds = toChoose(await kindRows()).filter((k) => k !== PRIVATE);
  const kind = kinds.includes("official") ? "official" : (kinds[0] ?? "official");
  const startsAt = at(day, hhmm);
  const endsAt = visitEnd(startsAt, null);
  const title = visitName(work.name, locale);
  return prisma.$transaction(async (tx) => {
    // The same lock as the programme form: a double tap or two people add it once.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"programme-day:" + day}))`;
    if ((await visitedOn(tx, day)).has(work.id)) return { ok: false as const, why: "already" as const };
    const placeId = await placeRow(tx, { name: (work.place ?? work.name).slice(0, 300), latitude: work.latitude, longitude: work.longitude, googlePlaceId: null, address: null, typed: true }, by.id);
    if ((await clashLines(tx, { id: "00000000-0000-0000-0000-000000000000", title, startsAt, reachAt: null, endsAt, endSaid: true, placeId }, locale)).length) return { ok: false as const, why: "clash" as const };
    const row = await tx.programme.create({ data: { kind, title, placeId, startsAt, endsAt, endSaid: true, workId: work.id, createdById: by.id, updatedById: by.id }, select: { id: true } });
    await inheritCrew(tx, by, { id: row.id, title, kind, startsAt });
    await takeOffWay(tx, day, work.id, { actor: { kind: "user", id: by.id, name: by.name }, via }, "did");
    await audit(tx, actorOf(by), via, { action: "programme.create", entityType: "programme", entityId: row.id, summary: `Programme added: ${title}, ${day} ${hhmm}`, after: { kind, title, date: day, start: hhmm, place: work.place ?? work.name } });
    return { ok: true as const, id: row.id };
  });
}
