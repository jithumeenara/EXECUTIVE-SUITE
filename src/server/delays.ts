import "server-only";
import type { Due, Facts } from "@/lib/alert-due";
import { prisma } from "@/lib/db";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { lateNote, oddNote, oddTrip, type DayNote } from "@/lib/day-note";
import { delaysOf, type Delay } from "@/lib/delay";
import { isSitting } from "@/lib/kinds";
import { dueAt } from "@/lib/programme-rules";
import { istDateKey, istDayRange } from "@/lib/time";
import { dayLine } from "@/server/day-ways";
import { tripView } from "@/server/trips";

// Running late today: the rows for src/lib/delay.ts, for the schedule and for the alert.

const LIVE = { status: { in: ["planned", "attended"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };

async function todays(now: Date) {
  const { start, end } = istDayRange(istDateKey(now));
  const rows = await prisma.programme.findMany({
    where: { ...LIVE, startsAt: { gte: start, lt: end } },
    select: { id: true, title: true, kind: true, startsAt: true, reachAt: true, endsAt: true, overAt: true, place: { select: { name: true } }, trip: { select: { departedAt: true, arrivedAt: true, legs: { select: { arrivesAt: true, departsAt: true } } } } },
    orderBy: { startsAt: "asc" },
  });
  // Nothing marked: nothing to work out.
  if (!rows.some((r) => r.trip?.departedAt || r.trip?.arrivedAt || r.overAt)) return { rows, delays: new Map<string, Delay>() };
  const views = new Map(await Promise.all(rows.map(async (r) => [r.id, r.trip?.arrivedAt ? null : ((await tripView(r.id, now))?.minutes ?? null)] as const)));
  const delays = delaysOf(
    rows.map((r) => {
      const due = dueAt(r);
      const legs = r.trip?.legs.filter((l) => l.departsAt < due) ?? [];
      return { id: r.id, due, startsAt: r.startsAt, endsAt: r.endsAt, fixedEnd: isSitting(r.kind), departedAt: r.trip?.departedAt ?? null, arrivedAt: r.trip?.arrivedAt ?? null, overAt: r.overAt, minutes: views.get(r.id) ?? null, landing: legs.length ? new Date(Math.max(...legs.map((l) => l.arrivesAt.getTime()))) : null };
    }),
  );
  // One that is over by the clock is not ahead any more.
  for (const r of rows) if (r.endsAt <= now) delays.delete(r.id);
  return { rows, delays };
}

/** By programme id: today's programmes still ahead that will be reached late. Empty for another day. */
export async function dayDelays(day: string, now: Date): Promise<Map<string, Delay>> {
  return day === istDateKey(now) ? (await todays(now)).delays : new Map();
}

/** One message for each mark that makes the day late (a new one when its first programme changes): the first programme it touches, and the next two. */
export async function dueDelays(now: Date): Promise<Due[]> {
  const { rows, delays } = await todays(now);
  const byMark = new Map<string, typeof rows>();
  for (const r of rows) {
    const d = delays.get(r.id);
    if (!d) continue;
    const mark = `${d.cause.mark}:${d.cause.stopId}:${d.cause.at.toISOString().slice(0, 16)}`;
    byMark.set(mark, [...(byMark.get(mark) ?? []), r]);
  }
  return [...byMark].map(([mark, list]): Due => {
    const [first, ...then] = list;
    const d = delays.get(first.id)!;
    const facts: Facts = { programmeId: first.id, title: first.title, private: first.kind === "private", place: first.place?.name ?? null, startsAt: dueAt(first).toISOString(), expected: d.expected.toISOString(), late: d.late, causePrivate: rows.some((r) => r.id === d.cause.stopId && r.kind === "private"), mark: d.cause.mark, markAt: d.cause.at.toISOString() };
    for (const i of [0, 1]) {
      const n = then[i];
      facts[`then${i}`] = n ? n.title : null;
      facts[`thenPrivate${i}`] = n ? n.kind === "private" : null;
      facts[`thenLate${i}`] = n ? delays.get(n.id)!.late : null;
    }
    // The first programme is part of the key: called off or moved, the message closes and the people of
    // the next one get theirs, never the changed text.
    return { key: `runningLate:${mark}:${first.id}`, kind: "runningLate", programmeId: first.id, facts, sendFrom: now, expiresAt: first.endsAt, fresh: now < d.expected };
  });
}

/** What the day's page and Today show: the ways, the clashes, and the moving picture of each programme. */
export async function dayLineNow(day: string, now: Date, t: Dictionary) {
  const { start, end } = istDayRange(day);
  const [line, delays, marked] = await Promise.all([
    dayLine(day),
    dayDelays(day, now),
    prisma.trip.findMany({ where: { departedAt: { not: null }, arrivedAt: { not: null }, programme: { ...LIVE, startsAt: { gte: start, lt: end } } }, select: { programmeId: true, departedAt: true, arrivedAt: true, timesReasonFor: true, legs: { select: { id: true }, take: 1 } } }),
  ]);
  const notes = new Map<string, DayNote>([...delays].map(([id, d]) => [id, lateNote(t, id, d)]));
  for (const m of marked) {
    const odd = oddTrip({ departedAt: m.departedAt, arrivedAt: m.arrivedAt, minutes: line.ways.get(m.programmeId)?.minutes ?? null, legs: m.legs.length > 0, reasonFor: m.timesReasonFor });
    if (odd) notes.set(m.programmeId, oddNote(t, m.programmeId, odd));
  }
  return { ...line, notes };
}
