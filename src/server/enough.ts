import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { refuse, type ActionResult } from "@/lib/action-result";
import type { CurrentUser } from "@/lib/current-user";
import { actorOf } from "@/lib/current-user";
import { assumedEnd } from "@/lib/programme-rules";
import { formatTime } from "@/lib/time";
import { audit } from "@/server/audit";
import { attendIn } from "@/server/trip-marks";

// "40 minutes are enough, leave at 10:40" (owner, 26 Dec 2026, DECISIONS 99). The office says until
// when they stay at a programme whose end nobody typed; the official start is never touched.

type Tx = Prisma.TransactionClient;

/**
 * The programme, locked and still one whose end may be said. Nobody waits for it: whoever holds it may
 * be waiting for the lock of the day that this one has, so "changed meanwhile" is said instead.
 */
async function mine(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "programmes" WHERE "id" = ${id}::uuid FOR UPDATE SKIP LOCKED`;
  if (!rows[0]) return null;
  const p = await tx.programme.findUniqueOrThrow({ where: { id }, select: { title: true, status: true, startsAt: true, reachAt: true, endsAt: true, endSaid: true, overAt: true } });
  return p.overAt || !["planned", "attended"].includes(p.status) ? null : p;
}

/** They stay until then. The caller has checked with the day that this is the time asked about. */
export async function stayUntil(tx: Tx, user: CurrentUser, id: string, until: Date, forTitle: string): Promise<boolean> {
  const p = await mine(tx, id);
  if (!p || until <= p.startsAt || until >= p.endsAt) return false;
  await tx.programme.update({ where: { id }, data: { endsAt: until, endSaid: true, version: { increment: 1 }, updatedById: user.id } });
  await attendIn(tx, id, new Date());
  await audit(tx, actorOf(user), "app", { action: "programme.enough", entityType: "programme", entityId: id, summary: `${p.title}: they leave at ${formatTime(until)}, to be at ${forTitle} in time`, before: { until: formatTime(p.endsAt) }, after: { until: formatTime(until) } });
  return true;
}

/** Back to the hour the app counts. */
export async function countAgainIn(tx: Tx, user: CurrentUser, id: string): Promise<ActionResult> {
  const p = await mine(tx, id);
  if (!p) return refuse("stale");
  if (!p.endSaid) return { ok: true, say: "saved" };
  const endsAt = assumedEnd(p.startsAt, p.reachAt);
  await tx.programme.update({ where: { id }, data: { endsAt, endSaid: false, version: { increment: 1 }, updatedById: user.id } });
  await attendIn(tx, id, new Date());
  await audit(tx, actorOf(user), "app", { action: "programme.counted", entityType: "programme", entityId: id, summary: `${p.title}: the usual time is counted again`, before: { until: formatTime(p.endsAt) }, after: { until: formatTime(endsAt) } });
  return { ok: true, say: "saved" };
}
