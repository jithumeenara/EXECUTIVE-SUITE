import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { refuse, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { dueAt } from "@/lib/programme-rules";
import { istDateKey } from "@/lib/time";
import { breakOf, breakShort, takeBreak, thereAt, undoBreak, type BreakKind } from "@/lib/trip-break";
import { MARK_UNTIL_HOURS } from "@/lib/trip-rules";
import { loginId, putOffArrived, type Doer } from "@/server/alert-settle";
import { audit } from "@/server/audit";
import { dayWays } from "@/server/day-ways";
import { dayAnalysis } from "@/server/programme-plan";
import { liveProgramme, lockedProgramme } from "@/server/trip-marks";

// A break on the way to a programme (UPDATE9, B): planned in the app, or said on the way in the app and on
// Telegram. The one place that writes trips.break*.

type Tx = Prisma.TransactionClient;
type Said = ActionResult & { already?: boolean };
const TRIP = { select: { id: true, version: true, departedAt: true, arrivedAt: true, breakMinutes: true, breakKind: true, breakPlace: true, breakOnWay: true, breakTaken: true, breakLast: true, breakUntil: true, legs: { select: { departsAt: true } } } } as const;

/** Left and not there yet: the minutes of the break they are in now (0: none), or null where none can be said. */
export async function onTheRoad(programmeId: string, now = new Date()): Promise<{ pause: number | null } | null> {
  const p = await prisma.programme.findUnique({ where: { id: programmeId }, select: { startsAt: true, reachAt: true, trip: TRIP } });
  if (!p?.trip?.departedAt || p.trip.arrivedAt) return null;
  return { pause: byTicket(p.trip, dueAt(p)) ? null : p.trip.breakUntil && p.trip.breakUntil > now ? (p.trip.breakLast ?? p.trip.breakTaken) : 0 };
}

/** The road there in minutes, read before the change is saved; 0 when it is not known. */
export async function roadTo(programmeId: string): Promise<{ road: number; free: number | null }> {
  const p = await prisma.programme.findUnique({ where: { id: programmeId }, select: { startsAt: true } });
  if (!p) return { road: 0, free: null };
  // The first programme of a day has nobody before it: what the day's line says.
  const day = istDateKey(p.startsAt);
  const gap = (await dayAnalysis(prisma, day)).gaps.find((g) => g.toId === programmeId);
  const road = gap ? gap.travelMinutes : ((await dayWays(day)).get(programmeId)?.minutes ?? null);
  return { road: road ?? 0, free: gap && road !== null ? gap.availableMinutes : null };
}

const byTicket = (trip: { legs: { departsAt: Date }[] } | null, due: Date) => !!trip?.legs.some((l) => l.departsAt < due);

/** A break is planned, changed or (`minutes` null) taken off. */
export async function planBreakIn(tx: Tx, d: Doer, id: string, version: string, b: { minutes: number; kind: BreakKind; place: string | null; onWay: boolean } | null, way: { road: number; free: number | null }, now: Date): Promise<{ r: ActionResult; short: number }> {
  const no = (r: ActionResult) => ({ r, short: 0 });
  const p = await lockedProgramme(tx, id);
  if (!p) return no(refuse("gone"));
  if (!liveProgramme(p)) return no(refuse("tripNotLive"));
  const trip = await tx.trip.findUnique({ where: { programmeId: id }, ...TRIP });
  const was = trip && { minutes: trip.breakMinutes, kind: trip.breakKind, place: trip.breakPlace, onWay: trip.breakOnWay };
  const is = b ?? { minutes: null, kind: null, place: null, onWay: true };
  const said = { ok: true as const, say: b ? ("breakSaved" as const) : ("breakGone" as const) };
  const short = () => breakShort(b && { ...b, taken: null, until: null }, way.free, way.road);
  // A second tap finds it saved.
  if ((was?.minutes ?? null) === is.minutes && (was?.kind ?? null) === is.kind && (!b || (was!.place === is.place && was!.onWay === is.onWay))) return { r: said, short: short() };
  if (String(trip?.version ?? 0) !== version) return no(refuse("stale"));
  if (b && byTicket(trip, dueAt(p))) return no(refuse("breakByTicket"));
  if (b && (trip?.arrivedAt || p.endsAt <= now)) return no(refuse("breakTooLate"));
  const data = { breakMinutes: is.minutes, breakKind: is.kind, breakPlace: is.place, breakOnWay: is.onWay, updatedById: loginId(d) };
  if (trip) await tx.trip.update({ where: { id: trip.id }, data: { ...data, version: { increment: 1 } } });
  else await tx.trip.create({ data: { ...data, programmeId: id, createdById: loginId(d) } });
  await audit(tx, d.actor, d.via, { action: "trip.break", entityType: "programme", entityId: id, summary: `Break on the way to ${p.title}: ${b ? `${b.minutes} min` : "none"}`, before: { pause: was?.minutes ?? null, pauseFor: was?.kind ?? null, pauseWhen: was?.kind ? (was.onWay ? "onWay" : "before") : null, pauseAt: was?.place ?? null }, after: { pause: is.minutes, pauseFor: is.kind, pauseWhen: b ? (is.onWay ? "onWay" : "before") : null, pauseAt: is.place } });
  return { r: said, short: short() };
}

/** A break said on the way (`minutes`), or that one taken back (null). `already`: said before, nothing changed. */
export async function sayBreakIn(tx: Tx, d: Doer, id: string, minutes: number | null, road: number, now: Date): Promise<Said> {
  const p = await lockedProgramme(tx, id);
  if (!p) return refuse("gone");
  if (!liveProgramme(p)) return refuse("tripNotLive");
  const trip = await tx.trip.findUnique({ where: { programmeId: id }, ...TRIP });
  if (!trip?.departedAt || trip.arrivedAt || now.getTime() > p.endsAt.getTime() + MARK_UNTIL_HOURS * 3_600_000) return refuse("breakTooLate");
  if (byTicket(trip, dueAt(p))) return refuse("breakByTicket");
  const b = breakOf(trip);
  const on = !!b?.until && b.until > now;
  // The one they are in counts once: a second tap, or a second phone.
  if (minutes !== null ? on : !on) return { ok: true, already: true };
  const next = minutes === null ? undoBreak(b, trip.breakLast, now) : takeBreak(b, minutes, now);
  if (minutes !== null && !next) return refuse("breakLong");
  await tx.trip.update({ where: { id: trip.id }, data: { breakTaken: next?.taken ?? null, breakLast: next && minutes, breakUntil: next?.until ?? null, updatedById: loginId(d), version: { increment: 1 } } });
  const due = dueAt(p).getTime();
  await putOffArrived(tx, p, new Date(Math.max(due, thereAt(trip.departedAt, road, next?.taken).getTime(), next?.until.getTime() ?? 0)), d, minutes ?? 0, now);
  await audit(tx, d.actor, d.via, { action: minutes === null ? "trip.breakBack" : "trip.breakOn", entityType: "programme", entityId: id, summary: minutes === null ? `Break on the way to ${p.title} taken back` : `Break on the way to ${p.title}: ${minutes} min`, before: { paused: trip.breakTaken }, after: { paused: next?.taken ?? null } });
  return { ok: true, say: minutes === null ? "undone" : "breakOn" };
}
