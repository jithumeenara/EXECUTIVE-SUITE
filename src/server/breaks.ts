import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { refuse, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { dueAt } from "@/lib/programme-rules";
import { istDateKey } from "@/lib/time";
import { breakOf, breakShort, endBreak, takeBreak, thereAt, thereWith, undoBreak, type BreakKind, type BreakNow } from "@/lib/trip-break";
import { MARK_UNTIL_HOURS } from "@/lib/trip-rules";
import { loginId, personId, putOffArrived, type Doer } from "@/server/alert-settle";
import { audit } from "@/server/audit";
import { dayWays } from "@/server/day-ways";
import { dayAnalysis } from "@/server/programme-plan";
import { liveProgramme, lockedProgramme } from "@/server/trip-marks";
import { isWithThem, type Who } from "@/server/with-them";

// A break on the way to a programme (UPDATE9, B): planned in the app, or said on the way in the app and on
// Telegram. The one place that writes trips.break*.

type Tx = Prisma.TransactionClient;
type Said = ActionResult & { already?: boolean };
/** A break that starts now, the one going on taken back (a mistake), or "we go on" before its time. */
export type BreakSaid = { minutes: number; kind: BreakNow | null; words: string | null } | "back" | "go";
const TRIP = { select: { id: true, version: true, departedAt: true, arrivedAt: true, breakMinutes: true, breakKind: true, breakPlace: true, breakOnWay: true, breakTaken: true, breakLast: true, breakUntil: true, breakNow: true, breakWords: true, legs: { select: { departsAt: true } } } } as const;

/** Left and not there yet: the minutes of the break they are in now (0: none), or null where `who` cannot say one. */
export async function onTheRoad(programmeId: string, who: Who, now = new Date()): Promise<{ pause: number | null } | null> {
  const p = await prisma.programme.findUnique({ where: { id: programmeId }, select: { startsAt: true, reachAt: true, trip: TRIP } });
  if (!p?.trip?.departedAt || p.trip.arrivedAt) return null;
  return { pause: byTicket(p.trip, dueAt(p)) || !(await isWithThem(prisma, who, programmeId)) ? null : p.trip.breakUntil && p.trip.breakUntil > now ? (p.trip.breakLast ?? p.trip.breakTaken) : 0 };
}

/** With what is said by now: when they would be there. Null: not on the way, or the road is not known. */
export async function thereNow(programmeId: string, due: Date): Promise<{ at: Date; late: number } | null> {
  const [t, { road, secret }] = await Promise.all([prisma.trip.findUnique({ where: { programmeId }, select: { departedAt: true, breakTaken: true } }), roadTo(programmeId)]);
  return t?.departedAt && !secret ? thereWith({ left: t.departedAt, road: road || null, taken: t.breakTaken, due }, 0, new Date()) : null;
}

/** The road there in minutes, read before the change is saved; 0 when it is not known. `secret`: from a private programme, so nothing worked out with it is said. */
export async function roadTo(programmeId: string): Promise<{ road: number; free: number | null; secret: boolean }> {
  const p = await prisma.programme.findUnique({ where: { id: programmeId }, select: { startsAt: true } });
  if (!p) return { road: 0, free: null, secret: false };
  // The first programme of a day has nobody before it: what the day's line says.
  const day = istDateKey(p.startsAt);
  const plan = await dayAnalysis(prisma, day);
  const gap = plan.gaps.find((g) => g.toId === programmeId);
  const secret = !!gap && gap.estimate?.source !== "own" && plan.programmes.find((x) => x.id === gap.fromId)?.kind === "private";
  const road = gap ? gap.travelMinutes : ((await dayWays(day)).get(programmeId)?.minutes ?? null);
  return { road: secret ? 0 : (road ?? 0), free: gap && road !== null && !secret ? gap.availableMinutes : null, secret };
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

/** What somebody who is with them says on the way. `already`: said before, nothing changed. */
export async function sayBreakIn(tx: Tx, d: Doer, id: string, act: BreakSaid, road: number, now: Date): Promise<Said> {
  const p = await lockedProgramme(tx, id);
  if (!p) return refuse("gone");
  if (!liveProgramme(p)) return refuse("tripNotLive");
  const trip = await tx.trip.findUnique({ where: { programmeId: id }, ...TRIP });
  if (!trip?.departedAt || trip.arrivedAt || now.getTime() > p.endsAt.getTime() + MARK_UNTIL_HOURS * 3_600_000) return refuse("breakTooLate");
  if (byTicket(trip, dueAt(p))) return refuse("breakByTicket");
  if (!(await isWithThem(tx, { userId: loginId(d), personId: personId(d) }, id))) return refuse("notWithThem");
  const said = typeof act === "object" ? act : null;
  const b = breakOf(trip);
  const on = !!b?.until && b.until > now;
  // The one they are in counts once: a second tap, or a second phone.
  if (said ? on : !on) return { ok: true, already: true, say: said ? "breakOnAlready" : undefined };
  const ended = act === "go" ? endBreak(b, trip.breakLast, now) : null;
  const next = said ? takeBreak(b, said.minutes, now) : (ended ?? undoBreak(b, trip.breakLast, now));
  if (said && !next) return refuse("breakLong");
  // Taken back: what the one before it was for is not known any more.
  const what = said ? { breakNow: said.kind, breakWords: said.kind === "other" ? said.words : null } : ended ? {} : { breakNow: null, breakWords: null };
  await tx.trip.update({ where: { id: trip.id }, data: { breakTaken: next?.taken ?? null, breakLast: said ? said.minutes : (ended?.last ?? null), breakUntil: next?.until ?? null, ...what, updatedById: loginId(d), version: { increment: 1 } } });
  const due = dueAt(p).getTime();
  await putOffArrived(tx, p, new Date(Math.max(due, thereAt(trip.departedAt, road, next?.taken).getTime(), next?.until.getTime() ?? 0)), d, said?.minutes ?? 0, now);
  await audit(tx, d.actor, d.via, { action: said ? "trip.breakOn" : ended ? "trip.breakEnd" : "trip.breakBack", entityType: "programme", entityId: id, summary: said ? `Break on the way to ${p.title}: ${said.minutes} min` : ended ? `Break on the way to ${p.title} is over: ${ended.last} min` : `Break on the way to ${p.title} taken back`, before: { paused: trip.breakTaken }, after: { paused: next?.taken ?? null } });
  return { ok: true, say: said ? "breakOn" : ended ? "breakOver" : "undone" };
}
