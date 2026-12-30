import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { refuse, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/db";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { HERE_EXACT_M, isFresh, kmLeft, offTheWay, type Left } from "@/lib/km-left";
import { packPlace, readPlace, type LivePlace } from "@/lib/live-place";
import { dueAt } from "@/lib/programme-rules";
import { istDateKey, istDayRange } from "@/lib/time";
import type { Point } from "@/lib/travel-estimate";
import { loginId, personId, type Doer } from "@/server/alert-settle";
import { audit } from "@/server/audit";
import { pointOf } from "@/server/day-ways";
import { liveOnTrip, privateNow } from "@/server/live-places";
import { startOf } from "@/server/stays";
import { liveProgramme, lockedProgramme } from "@/server/trip-marks";
import { isWithThem } from "@/server/with-them";

// "Here we are" on the way (owner, 27 Dec 2026; UPDATE10): one place, sent with one tap by somebody who is with
// them; or the live location shared in Telegram. It only says about how far it still is. It never marks
// "arrived", asks anything or makes anybody late. Only the last one is kept, sealed, until they are there.

type Tx = Prisma.TransactionClient;
type Db = Pick<Tx, "programme">;
const LIVE = { status: { in: ["planned", "attended"] }, OR: [{ invitation: null }, { invitation: "accepted" }] };
const spot = { select: { latitude: true, longitude: true } } as const;
const toPoint = (p: LivePlace): Point => ({ latitude: p.lat, longitude: p.lng });

/** Where this way began: the programme before it that day, the place chosen for it, or where the day starts. */
async function beginOf(db: Db, p: { id: string; startsAt: Date }, fromPlace: Parameters<typeof pointOf>[0]): Promise<Point | null> {
  const day = istDateKey(p.startsAt);
  const before = await db.programme.findFirst({ where: { ...LIVE, id: { not: p.id }, startsAt: { gte: istDayRange(day).start, lt: p.startsAt } }, orderBy: [{ startsAt: "desc" }, { id: "desc" }], select: { kind: true, place: spot } });
  // Nothing about where a private one was.
  if (before) return before.kind === "private" ? null : pointOf(before.place);
  return pointOf(fromPlace ?? (await startOf(day))?.place);
}

export async function shareHereIn(tx: Tx, d: Doer, id: string, place: LivePlace, exact: number, now: Date): Promise<ActionResult> {
  const p = await lockedProgramme(tx, id);
  if (!p) return refuse("gone");
  if (!liveProgramme(p) || p.kind === "private") return refuse("tripNotLive");
  if (!(await isWithThem(tx, { userId: loginId(d), personId: personId(d) }, id))) return refuse("notWithThem");
  const trip = await tx.trip.findUnique({ where: { programmeId: id }, select: { id: true, departedAt: true, arrivedAt: true, fromPlace: spot, programme: { select: { place: spot } }, legs: { select: { departsAt: true } } } });
  if (!trip?.departedAt || trip.arrivedAt || trip.legs.some((l) => l.departsAt < dueAt(p))) return refuse("hereTooLate");
  // Just after a private programme the place would tell where that was. The words do not say why.
  if (await privateNow(now, tx)) return refuse("herePause");
  if (exact > HERE_EXACT_M) return refuse("hereUnsure");
  const to = pointOf(trip.programme.place);
  if (to && offTheWay(toPoint(place), { from: await beginOf(tx, p, trip.fromPlace), to })) return refuse("hereOff");
  await tx.trip.update({ where: { id: trip.id }, data: { hereSealed: sealField(packPlace(place), FIELD.livePlace), hereAt: now } });
  // Never where.
  await audit(tx, d.actor, d.via, { action: "trip.here", entityType: "programme", entityId: id, summary: `${p.title}: sent where they are` });
  return { ok: true, say: "hereSent" };
}

export interface OnWay {
  left: Left | null;
  seenAt: Date;
  /** Opens the map at the tap: /api/live-place/<id>. */
  mapId: string;
}

/** On the way to this programme now: about how far it still is, from the newest place of somebody who is with them. Null: nobody sent one lately. */
export async function onWayTo(programmeId: string, road: { km: number | null; minutes: number | null }, now: Date): Promise<OnWay | null> {
  const p = await prisma.programme.findUnique({ where: { id: programmeId }, select: { id: true, kind: true, startsAt: true, place: spot, trip: { select: { id: true, departedAt: true, arrivedAt: true, driverId: true, people: { select: { personId: true } }, hereSealed: true, hereAt: true, fromPlace: spot } } } });
  const t = p?.trip;
  if (!p || !t?.departedAt || t.arrivedAt || p.kind === "private") return null;
  const own = t.hereAt && !(await privateNow(now)) ? { place: readPlace(openField(t.hereSealed, FIELD.livePlace)), seenAt: t.hereAt, mapId: t.id } : null;
  const live = await liveOnTrip([...(t.driverId ? [t.driverId] : []), ...t.people.map((x) => x.personId)], now);
  // One from before they left says nothing about this way.
  const last = [own, live].filter((x) => !!x && !!x.place && x.seenAt >= t.departedAt! && isFresh(x.seenAt, now)).sort((a, b) => +b!.seenAt - +a!.seenAt)[0];
  if (!last) return null;
  const to = pointOf(p.place);
  const from = to && (await beginOf(prisma, p, t.fromPlace));
  const here = toPoint(last.place!);
  return { left: to && !offTheWay(here, { from, to }) ? kmLeft(here, { from, to, km: road.km, minutes: road.minutes }) : null, seenAt: last.seenAt, mapId: last.mapId };
}
