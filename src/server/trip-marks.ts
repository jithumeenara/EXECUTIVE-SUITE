import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { refuse, type ActionResult } from "@/lib/action-result";
import { onSchedule } from "@/lib/programme-rules";
import { mayMark, type TripStep } from "@/lib/trip-rules";
import { loginId, personId, settleAlerts, type Doer } from "@/server/alert-settle";
import { audit } from "@/server/audit";

// "Left" and "Arrived": the one place that records them, for the app and Telegram alike.

type Tx = Prisma.TransactionClient;

/** The programme, locked, if it is there. */
export async function lockedProgramme(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "programmes" WHERE "id" = ${id}::uuid FOR UPDATE`;
  if (!rows[0]) return null;
  return tx.programme.findUniqueOrThrow({ where: { id }, select: { id: true, title: true, kind: true, startsAt: true, reachAt: true, endsAt: true, status: true, invitation: true } });
}

export const liveProgramme = (p: { status: string; invitation: string | null }) => onSchedule(p) && p.status !== "cancelled" && p.status !== "postponed";

/** `already`: somebody marked it before; nothing was changed. */
export async function markTripIn(tx: Tx, d: Doer, id: string, shown: TripStep, now = new Date()): Promise<ActionResult & { already?: boolean }> {
  const p = await lockedProgramme(tx, id);
  if (!p) return refuse("gone");
  if (!liveProgramme(p)) return refuse("tripNotLive");
  const trip = await tx.trip.findUnique({ where: { programmeId: id }, select: { id: true, departedAt: true, arrivedAt: true, legs: { select: { departsAt: true } } } });
  // A repeated tap (or a second phone) finds it marked already: nothing changes the second time.
  if ((shown === "left" && trip?.departedAt) || (shown === "arrived" && trip?.arrivedAt)) return { ok: true, already: true };
  const ok = mayMark(shown, trip, { ...p, legs: trip?.legs }, now);
  if (!ok.ok) return refuse(ok.say);
  const by = loginId(d);
  if (shown === "left") {
    const mark = { departedAt: now, departedById: by, departedByPersonId: personId(d), departedVia: d.via, updatedById: by };
    if (trip) await tx.trip.update({ where: { id: trip.id }, data: { ...mark, version: { increment: 1 } } });
    else await tx.trip.create({ data: { ...mark, programmeId: id, createdById: by } });
    await settleAlerts(tx, { programmeId: id }, ["leftYet"], d, { type: "left" });
  } else {
    await tx.trip.update({ where: { id: trip!.id }, data: { arrivedAt: now, arrivedById: by, arrivedByPersonId: personId(d), arrivedVia: d.via, updatedById: by, version: { increment: 1 } } });
  }
  await audit(tx, d.actor, d.via, {
    action: shown === "left" ? "trip.left" : "trip.arrived",
    entityType: "programme",
    entityId: id,
    summary: `${p.title}: ${shown === "left" ? "left" : "arrived"}`,
    after: { at: now.toISOString() },
  });
  return { ok: true, say: shown === "left" ? "leftSaved" : "arrivedSaved" };
}
