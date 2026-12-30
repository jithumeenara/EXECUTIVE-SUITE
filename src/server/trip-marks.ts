import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { refuse, type ActionResult, type AskWhen } from "@/lib/action-result";
import type { Clock, MarkAt, SentKind } from "@/lib/alerts";
import { momentOf } from "@/lib/mark-time";
import { dueAt, fromAt, onSchedule } from "@/lib/programme-rules";
import { LEG_LEAD } from "@/lib/alert-due";
import { istDateKey, istDayRange, toInputDateTime } from "@/lib/time";
import { FOR_NEXT_MIN, goesOnTo, earlyMark, lateMark, leftForNext, markFrom, MARK_UNTIL_HOURS, mayMark, wasThere, type TripStep } from "@/lib/trip-rules";
import { BREAK, breakOf, leaveWithBreak } from "@/lib/trip-break";
import { prisma } from "@/lib/db";
import { askAgain, loginId, personId, settleAlerts, type Doer } from "@/server/alert-settle";
import { audit } from "@/server/audit";
import { dayAnalysis } from "@/server/programme-plan";
import { getSetting } from "@/server/system-settings";
import { tripView } from "@/server/trips";

// "Left" and "Arrived": the one place that records them, for the app and Telegram alike.

type Tx = Prisma.TransactionClient;

/** The programme, locked, if it is there. */
export async function lockedProgramme(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "programmes" WHERE "id" = ${id}::uuid FOR UPDATE`;
  if (!rows[0]) return null;
  return tx.programme.findUniqueOrThrow({ where: { id }, select: { id: true, title: true, kind: true, startsAt: true, reachAt: true, endsAt: true, status: true, invitation: true, overAt: true, placeId: true } });
}

export const liveProgramme = (p: { status: string; invitation: string | null }) => onSchedule(p) && p.status !== "cancelled" && p.status !== "postponed";

/**
 * Somebody who arrived there and is gone, or was there until its end, attended it: nobody is asked again
 * (owner, 26 Dec 2026). Kept without a person's name, and only while nobody has said it by hand; when
 * such a mark is taken back, so is this. The caller holds the lock on the programme.
 */
export async function attendIn(tx: Tx, id: string, now: Date): Promise<boolean> {
  const p = await tx.programme.findUniqueOrThrow({ where: { id }, select: { title: true, status: true, invitation: true, statusAt: true, statusById: true, startsAt: true, reachAt: true, endsAt: true, overAt: true, trip: { select: { arrivedAt: true, legs: { select: { departsAt: true } } } } } });
  if (!onSchedule(p)) return false;
  const was = wasThere({ ...p, arrivedAt: p.trip?.arrivedAt ?? null, legs: p.trip?.legs }, now);
  const to = was && p.status === "planned" && !p.statusAt ? "attended" : !was && p.status === "attended" && p.statusAt && !p.statusById ? "planned" : null;
  if (!to) return false;
  await tx.programme.update({ where: { id }, data: { status: to, statusAt: to === "attended" ? now : null, version: { increment: 1 } } });
  await audit(tx, { kind: "app" }, "system", { action: "programme.status", entityType: "programme", entityId: id, summary: `${p.title}: ${p.status} → ${to}`, before: { status: p.status }, after: { status: to } });
  return true;
}

/**
 * "Arrived" or "left from there" said now is newer than a mark somebody took away before: it answers
 * "attended?" again (owner, 26 Dec 2026). "Not attended" by hand has another status and stays.
 */
async function newerThanTakenAway(tx: Tx, id: string): Promise<void> {
  await tx.programme.updateMany({ where: { id, status: "planned", statusAt: { not: null } }, data: { statusAt: null, statusById: null } });
}

/** Those whose end came after "arrived" was marked: run by the worker. How many. */
export async function attendArrived(now: Date): Promise<number> {
  const rows = await prisma.programme.findMany({
    where: { status: "planned", statusAt: null, AND: [{ OR: [{ invitation: null }, { invitation: "accepted" }] }, { OR: [{ overAt: { not: null }, startsAt: { lte: new Date(now.getTime() + 24 * 3_600_000) } }, { endsAt: { lte: now }, trip: { arrivedAt: { not: null } } }] }] },
    select: { id: true },
    orderBy: { startsAt: "desc" },
    take: 200,
  });
  let n = 0;
  for (const r of rows) {
    // One that fails is tried again in a minute; the others do not wait behind it.
    try {
      if (await prisma.$transaction(async (tx) => !!(await lockedProgramme(tx, r.id)) && attendIn(tx, r.id, now))) n++;
    } catch (err) {
      console.error("Not marked as attended:", err instanceof Error ? err.message : err);
    }
  }
  return n;
}

/** Left, then there, then away again; and none of them on another day. */
function wrongTimes(t: { left: Date | null; arrived: Date | null; over: Date | null }, p: { startsAt: Date; reachAt: Date | null; endsAt: Date }, legs?: readonly { departsAt: Date }[]) {
  const given = [t.left, t.arrived, t.over].filter((x): x is Date => x !== null);
  if (given.some((x, i) => i > 0 && x < given[i - 1])) return "timeOrder" as const;
  if (given.some((x) => x < markFrom(fromAt(p), legs))) return "tripTooEarly" as const;
  if (given.some((x) => x.getTime() > p.endsAt.getTime() + MARK_UNTIL_HOURS * 3_600_000)) return "tripTooLate" as const;
  return null;
}

/** The programme they go to when they leave `id` at `over`, and when to leave for it. Null: none that day, the same place, or by another way. */
async function nextOf(tx: Tx, id: string, over: Date): Promise<{ id: string; leave: Date } | null> {
  const p = await tx.programme.findUnique({ where: { id }, select: { startsAt: true } });
  if (!p) return null;
  const day = await dayAnalysis(tx, istDateKey(p.startsAt));
  const to = goesOnTo(day.programmes, id, over);
  if (!to) return null;
  const gap = day.gaps.find((g) => g.toId === to.id);
  if (gap?.fromId === id && gap.travelMinutes === 0) return null;
  const n = await tx.programme.findUniqueOrThrow({ where: { id: to.id }, select: { startsAt: true, reachAt: true, trip: { select: { ...BREAK, legs: { select: { mode: true, departsAt: true }, orderBy: { departsAt: "asc" } } } } } });
  const due = dueAt(n);
  const leg = n.trip?.legs.find((l) => l.departsAt < due);
  if (!leg && (gap?.far || gap?.journeyId)) return null;
  // With the road to the station when it is known.
  const leave = leaveWithBreak(gap?.leaveBy ?? gap?.latestDeparture ?? null, breakOf(n.trip, !!leg), over);
  const station = leg ? leg.departsAt.getTime() - (LEG_LEAD[leg.mode] ?? 30) * 60_000 : null;
  return { id: to.id, leave: new Date(leave || station ? Math.min(leave?.getTime() ?? Infinity, station ?? Infinity) : due.getTime() - 30 * 60_000) };
}

interface Onward {
  next: { id: string; leave: Date } | null;
  /** Those whose "left" was made by the time that stands on this programme now. */
  made: string[];
}

/** This programme and those its "left from there" touches, locked in the day's order as everywhere. */
async function lockWithNext(tx: Tx, id: string, is: Date | null): Promise<{ p: Awaited<ReturnType<typeof lockedProgramme>>; on: Onward }> {
  const cur = await tx.programme.findUnique({ where: { id }, select: { startsAt: true, overAt: true } });
  const { start, end } = istDayRange(istDateKey(cur?.startsAt ?? new Date()));
  const made = cur?.overAt ? await tx.trip.findMany({ where: { departedAt: cur.overAt, programmeId: { not: id }, programme: { startsAt: { gte: start, lt: end } } }, select: { programmeId: true } }) : [];
  const on: Onward = { next: is && (await nextOf(tx, id, is)), made: made.map((x) => x.programmeId) };
  await tx.$queryRaw`SELECT "id" FROM "programmes" WHERE "id" = ANY(${[id, ...on.made, ...(on.next ? [on.next.id] : [])]}::uuid[]) ORDER BY "startsAt", "id" FOR UPDATE`;
  return { p: await lockedProgramme(tx, id), on };
}

/** So many minutes before the time to leave it counts: at least an hour, and never less than "ready to leave?" is asked before. */
const windowNow = async () => Math.min(180, Math.max(FOR_NEXT_MIN, Number(await getSetting("alerts.leadMinutes")) || 0));

/**
 * "Left from there" is leaving for the next one too, when it is about time to (owner, 27 Dec 2026): the
 * day's line says so and nobody is asked "ready to leave?" again. A mark made here goes along when that
 * time is corrected or taken back; one that somebody gave for the next one itself stays.
 */
async function leftForNextIn(tx: Tx, d: Doer, { next, made }: Onward, was: Date | null, is: Date | null, now: Date): Promise<void> {
  const window = await windowNow();
  for (const id of new Set([...made, ...(next ? [next.id] : [])])) {
    const n = await lockedProgramme(tx, id);
    if (!n || !liveProgramme(n)) continue;
    const trip = await tx.trip.findUnique({ where: { programmeId: id }, select: { id: true, departedAt: true, arrivedAt: true } });
    const mine = !!was && trip?.departedAt?.getTime() === was.getTime();
    if (!mine && (trip?.departedAt || trip?.arrivedAt || n.status !== "planned")) continue;
    // Corrected later on, the clock does not count any more: only the times do.
    const to = is && next?.id === id && leftForNext(is, { leave: next.leave, endsAt: n.endsAt }, mine ? is : now, window) ? is : null;
    if (!to && !mine) continue;
    if (to && trip?.arrivedAt && to > trip.arrivedAt) continue;
    const by = loginId(d);
    const mark = { departedAt: to, departedById: to && by, departedByPersonId: to && personId(d), departedVia: to && d.via, ...(to ? {} : NO_BREAK), updatedById: by };
    if (trip) await tx.trip.update({ where: { id: trip.id }, data: { ...mark, version: { increment: 1 } } });
    else await tx.trip.create({ data: { ...mark, programmeId: id, createdById: by } });
    if (to) await settleAlerts(tx, { programmeId: id }, ["leftYet"], d, { type: "left", facts: { markedAt: to.toISOString() } });
    else if (!trip?.arrivedAt) await askAgain(tx, n, "leftYet", now);
    await audit(tx, d.actor, d.via, to
      ? { action: "trip.left", entityType: "programme", entityId: id, summary: `${n.title}: left`, before: mine ? { at: was!.toISOString() } : undefined, after: { at: to.toISOString() } }
      : { action: "trip.undo", entityType: "programme", entityId: id, summary: `${n.title}: "left" taken back`, before: { left: was!.toISOString() } });
  }
}

/** They have left the place of this programme (asked at its end, when no other programme follows soon). */
export async function markOverIn(tx: Tx, d: Doer, id: string, now = new Date(), at?: Clock): Promise<ActionResult & { already?: boolean }> {
  const ends = (await tx.programme.findUnique({ where: { id }, select: { endsAt: true } }))?.endsAt;
  const { p, on } = await lockWithNext(tx, id, ends && at ? momentOf(at, ends, now) : now);
  if (!p) return refuse("gone");
  if (!liveProgramme(p)) return refuse("tripNotLive");
  if (p.overAt) return { ok: true, already: true };
  const when = at ? momentOf(at, p.endsAt, now) : now;
  if (!when) return refuse("timeFuture");
  const trip = await tx.trip.findUnique({ where: { programmeId: id }, select: { departedAt: true, arrivedAt: true, legs: { select: { departsAt: true } } } });
  const bad = when < fromAt(p) && !trip?.arrivedAt ? "tripTooEarly" : wrongTimes({ left: trip?.departedAt ?? null, arrived: trip?.arrivedAt ?? null, over: when }, p, trip?.legs);
  if (bad) return refuse(bad);
  await tx.programme.update({ where: { id }, data: { overAt: when, overVia: d.via } });
  await settleAlerts(tx, { programmeId: id }, ["overYet"], d, { type: "left", facts: { markedAt: when.toISOString() } });
  await audit(tx, d.actor, d.via, { action: "programme.over", entityType: "programme", entityId: id, summary: `${p.title}: left from there`, after: { at: when.toISOString() } });
  await leftForNextIn(tx, d, on, null, when, now);
  await newerThanTakenAway(tx, id);
  await attendIn(tx, id, now);
  return { ok: true, say: "overSaved" };
}

/** A break said on the way goes with "left". */
export const NO_BREAK = { breakTaken: null, breakLast: null, breakUntil: null, breakNow: null, breakWords: null, hereSealed: null, hereAt: null } as const;
const isClock = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const shownTime = (x: Date | null) => (x ? toInputDateTime(x).slice(11, 16) : "");
export interface GivenTimes {
  left: string;
  arrived: string;
  over: string;
  /** "Left from there" as the form showed it: somebody may have marked it in Telegram meanwhile. */
  overWas: string;
}

/** The three times given or corrected together in the app. An empty one is taken back. */
export async function setTimesIn(tx: Tx, d: Doer, id: string, version: string, given: GivenTimes, now = new Date()): Promise<ActionResult> {
  const cur = await tx.programme.findUnique({ where: { id }, select: { endsAt: true, overAt: true } });
  const over = given.over.trim();
  const { p, on } = await lockWithNext(tx, id, cur && over === shownTime(cur.overAt) ? cur.overAt : cur && isClock(over) ? momentOf({ clock: over }, cur.endsAt, now) : null);
  if (!p) return refuse("gone");
  if (!liveProgramme(p)) return refuse("tripNotLive");
  const trip = await tx.trip.findUnique({ where: { programmeId: id }, select: { id: true, version: true, departedAt: true, arrivedAt: true, legs: { select: { departsAt: true } } } });
  if (String(trip?.version ?? 0) !== version) return refuse("stale");
  const was = { left: trip?.departedAt ?? null, arrived: trip?.arrivedAt ?? null, over: p.overAt };
  if (given.overWas !== shownTime(was.over)) return refuse("stale");
  const is: typeof was = { ...was };
  for (const k of ["left", "arrived", "over"] as const) {
    const v = given[k].trim();
    if (v === shownTime(was[k])) continue;
    if (v && !isClock(v)) return refuse("timeWrong", [k]);
    is[k] = v ? momentOf({ clock: v }, k === "over" ? p.endsAt : dueAt(p), now) : null;
    if (v && !is[k]) return refuse("timeFuture", [k]);
  }
  const changed = (["left", "arrived", "over"] as const).filter((k) => is[k]?.getTime() !== was[k]?.getTime());
  if (!changed.length) return { ok: true, say: "timesSaved" };
  const bad = wrongTimes(is, p, trip?.legs);
  if (bad) return refuse(bad, changed);
  const by = loginId(d);
  if (changed.includes("left") || changed.includes("arrived")) {
    const data = {
      ...(changed.includes("left") ? { departedAt: is.left, departedById: is.left && by, departedByPersonId: is.left && personId(d), departedVia: is.left && d.via, ...(is.left ? {} : NO_BREAK) } : {}),
      ...(changed.includes("arrived") ? { arrivedAt: is.arrived, arrivedById: is.arrived && by, arrivedByPersonId: is.arrived && personId(d), arrivedVia: is.arrived && d.via } : {}),
      // A reason was given for the times before: it goes with them.
      timesReason: null,
      timesReasonFor: null,
      updatedById: by,
    };
    if (trip) await tx.trip.update({ where: { id: trip.id }, data: { ...data, version: { increment: 1 } } });
    else await tx.trip.create({ data: { ...data, programmeId: id, createdById: by } });
  }
  if (changed.includes("over")) await tx.programme.update({ where: { id }, data: { overAt: is.over, overVia: is.over && d.via } });
  const settle = (kinds: SentKind[], type: string, at: Date) => settleAlerts(tx, { programmeId: id }, kinds, d, { type, facts: { markedAt: at.toISOString() } });
  if (is.over) await settle(["overYet"], "left", is.over);
  if (is.arrived) await settle(["leftYet", "arrivedYet"], "arrived", is.arrived);
  else if (is.left) await settle(["leftYet"], "left", is.left);
  // What was taken back is asked again.
  if (was.over && !is.over) await askAgain(tx, p, "overYet", now);
  if (was.arrived && !is.arrived) await askAgain(tx, p, "arrivedYet", now);
  if (was.left && !is.left && !is.arrived) await askAgain(tx, p, "leftYet", now);
  const iso = (t: typeof was) => Object.fromEntries(changed.map((k) => [k, t[k]?.toISOString() ?? null]));
  await audit(tx, d.actor, d.via, { action: "trip.times", entityType: "programme", entityId: id, summary: `${p.title}: times corrected`, before: iso(was), after: iso(is) });
  if (changed.includes("over")) await leftForNextIn(tx, d, on, was.over, is.over, now);
  if (changed.some((k) => k !== "left" && is[k])) await newerThanTakenAway(tx, id);
  await attendIn(tx, id, now);
  return { ok: true, say: "timesSaved" };
}

/** Tapped late, so it is asked when it was; null when a tap means this minute. Changes nothing. */
export async function whenAsked(id: string, step: TripStep, now = new Date()): Promise<AskWhen | null> {
  const p = await prisma.programme.findUnique({ where: { id }, select: { startsAt: true, reachAt: true, endsAt: true, status: true, invitation: true, trip: { select: { departedAt: true, arrivedAt: true, legs: { select: { departsAt: true } } } } } });
  if (!p || !liveProgramme(p)) return null;
  const leaveBy = step === "left" ? ((await tripView(id, now))?.leaveBy ?? null) : null;
  const late = lateMark(step, p.trip, { ...p, legs: p.trip?.legs }, leaveBy, now);
  if (late) return { step, onTime: late.onTime && toInputDateTime(late.onTime).slice(11, 16) };
  return earlyMark(step, p.trip, { ...p, legs: p.trip?.legs }, leaveBy, now) ? { step, onTime: null, early: true } : null;
}

/** `already`: somebody marked it before; nothing was changed. */
export async function markTripIn(tx: Tx, d: Doer, id: string, shown: TripStep, now = new Date(), at?: MarkAt): Promise<ActionResult & { already?: boolean }> {
  const p = await lockedProgramme(tx, id);
  if (!p) return refuse("gone");
  if (!liveProgramme(p)) return refuse("tripNotLive");
  const trip = await tx.trip.findUnique({ where: { programmeId: id }, select: { id: true, departedAt: true, arrivedAt: true, legs: { select: { departsAt: true } } } });
  // A repeated tap (or a second phone) finds it marked already: nothing changes the second time.
  if ((shown === "left" && trip?.departedAt) || (shown === "arrived" && trip?.arrivedAt)) return { ok: true, already: true };
  let when = now;
  if (at && at !== "now") {
    const given = at === "due" ? dueAt(p) : momentOf(at, dueAt(p), now);
    if (!given || given > now) return refuse("timeFuture");
    const bad = wrongTimes({ left: shown === "left" ? given : (trip?.departedAt ?? null), arrived: shown === "left" ? (trip?.arrivedAt ?? null) : given, over: p.overAt }, p, trip?.legs);
    if (bad) return refuse(bad);
    when = given;
  } else {
    const ok = mayMark(shown, trip, { ...p, legs: trip?.legs }, now);
    if (!ok.ok) return refuse(ok.say);
  }
  const by = loginId(d);
  const said = { type: shown, facts: { markedAt: when.toISOString() } };
  if (shown === "left") {
    const mark = { departedAt: when, departedById: by, departedByPersonId: personId(d), departedVia: d.via, updatedById: by };
    if (trip) await tx.trip.update({ where: { id: trip.id }, data: { ...mark, version: { increment: 1 } } });
    else await tx.trip.create({ data: { ...mark, programmeId: id, createdById: by } });
    await settleAlerts(tx, { programmeId: id }, ["leftYet"], d, said);
  } else {
    const mark = { arrivedAt: when, arrivedById: by, arrivedByPersonId: personId(d), arrivedVia: d.via, hereSealed: null, hereAt: null, updatedById: by };
    if (trip) await tx.trip.update({ where: { id: trip.id }, data: { ...mark, version: { increment: 1 } } });
    else await tx.trip.create({ data: { ...mark, programmeId: id, createdById: by } });
    await settleAlerts(tx, { programmeId: id }, ["leftYet", "arrivedYet"], d, said);
  }
  await audit(tx, d.actor, d.via, {
    action: shown === "left" ? "trip.left" : "trip.arrived",
    entityType: "programme",
    entityId: id,
    summary: `${p.title}: ${shown === "left" ? "left" : "arrived"}`,
    after: { at: when.toISOString() },
  });
  if (shown === "arrived") await newerThanTakenAway(tx, id);
  await attendIn(tx, id, now);
  return { ok: true, say: shown === "left" ? "leftSaved" : "arrivedSaved" };
}
