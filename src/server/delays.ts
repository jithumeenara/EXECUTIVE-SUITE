import "server-only";
import type { Due, Facts } from "@/lib/alert-due";
import { prisma } from "@/lib/db";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { lateNote, oddNote, oddTrip, type DayNote } from "@/lib/day-note";
import { delaysOf, lateMarks, type Delay } from "@/lib/delay";
import { mergesLate } from "@/lib/greeting";
import { greetingDue, greetingsOf } from "@/server/greetings";
import { dueAt, endKnown } from "@/lib/programme-rules";
import { istDateKey, istDayRange } from "@/lib/time";
import { dayLine, firstWay } from "@/server/day-ways";
import { onWayTo } from "@/server/on-way-here";
import { tripView } from "@/server/trips";
import { myWays } from "@/server/with-them";

// Running late today: the rows for src/lib/delay.ts, for the schedule and for the alert.

const LIVE = { status: { in: ["planned", "attended"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };

/** Twelve o'clock ends no journey: so long before and after now belongs to it too. */
const NIGHT = 6 * 3_600_000;
/** One that ends so shortly before the next: they go straight there. */
const CLOSE = 3 * 3_600_000;
const around = (now: Date) => [new Date(now.getTime() - NIGHT), new Date(now.getTime() + NIGHT)] as const;

async function todays(now: Date) {
  const day = istDayRange(istDateKey(now));
  const [since, until] = around(now);
  const [start, end] = [since < day.start ? since : day.start, until > day.end ? until : day.end];
  const rows = await prisma.programme.findMany({
    where: { AND: [LIVE, { startsAt: { lt: end }, OR: [{ startsAt: { gte: start } }, { endsAt: { gte: start } }, { overAt: { gte: start } }] }] },
    select: { id: true, title: true, kind: true, quiet: true, startsAt: true, reachAt: true, endsAt: true, endSaid: true, overAt: true, place: { select: { name: true, latitude: true, longitude: true } }, trip: { select: { departedAt: true, arrivedAt: true } } },
    orderBy: { startsAt: "asc" },
  });
  // Nothing marked: nothing to work out.
  if (!rows.some((r) => r.trip?.departedAt || r.trip?.arrivedAt || r.overAt)) return { rows, stops: [], delays: new Map<string, Delay>(), views: new Map<string, null>() };
  const views = new Map(await Promise.all(rows.map(async (r) => [r.id, r.trip?.arrivedAt ? null : await tripView(r.id, now)] as const)));
  // The first one after twelve: from the programme just before it, not from where that day starts.
  const minutesTo = async (r: (typeof rows)[number]) => {
    // How late they reach a private one tells how far away it is (DECISIONS 131).
    if (r.kind === "private") return null;
    const v = views.get(r.id);
    if (!v || v.own || !v.first) return v?.minutes ?? null;
    const near = dueAt(r).getTime() - CLOSE;
    const before = rows.filter((x) => x.startsAt < r.startsAt && istDateKey(x.startsAt) !== istDateKey(r.startsAt) && (x.overAt ?? x.endsAt).getTime() > near).at(-1);
    // From a private one the minutes would tell where it was.
    if (before?.kind === "private") return null;
    return before ? (await firstWay(before.place, r.place, dueAt(r), null)).minutes : v.minutes;
  };
  const minutes = new Map(await Promise.all(rows.map(async (r) => [r.id, await minutesTo(r)] as const)));
  const stops = rows.map((r) => ({ id: r.id, due: dueAt(r), startsAt: r.startsAt, endsAt: r.endsAt, fixedEnd: endKnown(r), departedAt: r.trip?.departedAt ?? null, arrivedAt: r.trip?.arrivedAt ?? null, overAt: r.overAt, minutes: minutes.get(r.id) ?? null, taken: views.get(r.id)?.pause?.taken ?? null, landing: views.get(r.id)?.legsReach ?? null }));
  return { rows, stops, delays: delaysOf(stops), views };
}

/** By programme id: the programmes of today (and of the night around it) still ahead that will be reached late. Empty for another day. */
export async function dayDelays(day: string, now: Date): Promise<Map<string, Delay>> {
  if (![now, ...around(now)].some((d) => istDateKey(d) === day)) return new Map();
  const { rows, delays } = await todays(now);
  // One that is over by the clock is not ahead any more.
  for (const r of rows) if (r.endsAt <= now) delays.delete(r.id);
  return delays;
}

/**
 * One message for each mark that makes the day late (`lateMarks`): the first programme still ahead, and the next
 * two. And the word after "arrived" or "left": where the same mark has both, they are one message.
 */
export async function dueDelays(now: Date): Promise<Due[]> {
  const today = await todays(now);
  const { rows, stops, delays } = today;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const greetings = await greetingsOf(today, now);
  const marks = lateMarks(stops, delays, now);
  const keys = marks.length && greetings.size ? [...greetings.values()].map((g) => g.key) : [];
  // Told already: whoever read it is not told the same mark again.
  const told = new Set(keys.length ? (await prisma.alert.findMany({ where: { key: { in: keys }, deliveries: { some: { sentAt: { not: null } } } }, select: { key: true } })).map((a) => a.key) : []);
  const merged = new Set<string>();
  const late = marks.map(({ key, ahead }): Due => {
    const [first, ...then] = ahead.map((s) => byId.get(s.id)!);
    const d = delays.get(first.id)!;
    const facts: Facts = { programmeId: first.id, title: first.title, private: first.kind === "private", place: first.place?.name ?? null, startsAt: dueAt(first).toISOString(), expected: d.expected.toISOString(), late: d.late, causePrivate: rows.some((r) => r.kind === "private" && (r.id === d.cause.stopId || r.overAt?.getTime() === d.cause.at.getTime())), mark: d.cause.mark, markAt: d.cause.at.toISOString() };
    for (const i of [0, 1]) {
      const n = then[i];
      facts[`then${i}`] = n ? n.title : null;
      facts[`thenPrivate${i}`] = n ? n.kind === "private" : null;
      facts[`thenLate${i}`] = n ? delays.get(n.id)!.late : null;
    }
    // The first programme it touched is part of the key: called off or moved, the message closes and the
    // people of the next one get theirs, never the changed text.
    // The same mark has a word of its own: it waits for it and carries it.
    const g = d.cause.mark === "over" ? undefined : greetings.get(`${d.cause.mark}:${d.cause.stopId}`);
    let wait = false;
    if (g) {
      merged.add(g.key);
      if (told.has(g.key)) facts.gDone = g.key;
      else if (mergesLate(g.greet.c)) {
        Object.assign(facts, g.facts);
        wait = g.wait;
      }
    }
    return { key, kind: "runningLate", programmeId: first.id, facts, sendFrom: now, expiresAt: first.endsAt, fresh: !wait && now < d.expected };
  });
  return [...late, ...[...greetings.values()].filter((g) => !g.wait && !merged.has(g.key)).map((g) => greetingDue(g, now))];
}

/** What the day's page and Today show: the ways, the clashes, and the moving picture of each programme. */
export async function dayLineNow(day: string, now: Date, t: Dictionary, userId: string) {
  const { start, end } = istDayRange(day);
  const [line, delays, marked, going, mine] = await Promise.all([
    dayLine(day),
    dayDelays(day, now),
    prisma.trip.findMany({ where: { departedAt: { not: null }, arrivedAt: { not: null }, programme: { ...LIVE, startsAt: { gte: start, lt: end } } }, select: { programmeId: true, departedAt: true, arrivedAt: true, timesReasonFor: true, legs: { select: { id: true }, take: 1 } } }),
    // Under way now: the last one they left for.
    prisma.trip.findFirst({ where: { departedAt: { not: null, lte: now }, arrivedAt: null, programme: { ...LIVE, startsAt: { gte: start, lt: end } } }, orderBy: { departedAt: "desc" }, select: { programmeId: true } }),
    myWays(userId, day),
  ]);
  const road = going ? line.ways.get(going.programmeId) : undefined;
  const onWay = going && road ? await onWayTo(going.programmeId, road, now) : null;
  const notes = new Map<string, DayNote>([...delays].map(([id, d]) => [id, lateNote(t, id, d)]));
  for (const m of marked) {
    const odd = oddTrip({ departedAt: m.departedAt, arrivedAt: m.arrivedAt, minutes: line.ways.get(m.programmeId)?.minutes ?? null, legs: m.legs.length > 0, reasonFor: m.timesReasonFor });
    if (odd) notes.set(m.programmeId, oddNote(t, m.programmeId, odd));
  }
  return { ...line, notes, mine, onWay: onWay && going ? { to: going.programmeId, ...onWay } : null };
}
