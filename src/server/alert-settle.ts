import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { CurrentUser } from "@/lib/current-user";
import { ANSWER_FOR_MS } from "@/lib/alert-due";
import { arrivedYetKey, leftYetKey, nextRound, overYetKey, type SentKind } from "@/lib/alerts";
import { landedYetKey } from "@/lib/journey-due";
import { dueAt } from "@/lib/programme-rules";
import type { Actor, Channel } from "@/server/audit";

// Who does something that may also be done from Telegram, and the alerts it answers. The change
// itself and its alerts are settled in one transaction, so the app and Telegram always agree.

type Tx = Prisma.TransactionClient;
const ASK_AGAIN_MIN = 5;

export interface Doer {
  actor: Exclude<Actor, { kind: "app" }>;
  via: Extract<Channel, "app" | "telegram">;
}

export const inApp = (u: CurrentUser): Doer => ({ actor: { kind: "user", id: u.id, name: u.name }, via: "app" });
export const loginId = (d: Doer) => (d.actor.kind === "user" ? d.actor.id : null);
export const personId = (d: Doer) => (d.actor.kind === "staff" ? d.actor.id : null);

/**
 * Marks the open alerts about this programme or work as answered; the messages follow later
 * (src/server/alerts.ts). The caller holds the lock on the programme or work row.
 */
export async function settleAlerts(tx: Tx, about: { programmeId: string } | { workId: string } | { legId: string }, kinds: SentKind[], d: Doer, answer: { type: string; value?: number; facts?: Record<string, string> }) {
  const facts = JSON.stringify(answer.facts ?? {});
  const [column, id] = "programmeId" in about ? [`"programmeId" = $1::uuid`, about.programmeId] : "workId" in about ? [`"workId" = $1::uuid`, about.workId] : [`"facts"->>'legId' = $1`, about.legId];
  // The condition is one of the three above, never input.
  await tx.$executeRawUnsafe(
    `UPDATE "alerts" SET "state" = 'answered', "answer" = $2, "answerValue" = $3, "answeredAt" = now() AT TIME ZONE 'UTC', "answeredById" = $4, "answeredByPersonId" = $5::uuid, "answeredName" = $6, "answeredVia" = $7, "facts" = "facts" || $8::jsonb
     WHERE ${column} AND "state" = 'open' AND "kind" = ANY($9::text[])`,
    id,
    answer.type,
    answer.value ?? null,
    loginId(d),
    personId(d),
    d.actor.name.slice(0, 200),
    d.via,
    facts,
    kinds,
  );
}

/**
 * A mark was a mistake and is taken back: the question that it answered comes again in a few minutes
 * (long enough to mark it right). The caller holds the lock on the programme.
 */
export async function askAgain(tx: Tx, p: { id: string; startsAt: Date; reachAt: Date | null }, kind: "leftYet" | "arrivedYet" | "overYet" = "leftYet", now = new Date()) {
  // "Arrived?" that waits for later and that nobody has seen would stand in its way; it is made again when they leave.
  if (kind === "leftYet") await tx.alert.deleteMany({ where: { programmeId: p.id, kind: "arrivedYet", state: "open", NOT: { key: { contains: "#" } }, sendFrom: { gt: now }, deliveries: { none: {} } } });
  const key = kind === "leftYet" ? leftYetKey(p.id, dueAt(p)) : kind === "arrivedYet" ? arrivedYetKey(p.id, dueAt(p)) : overYetKey(p.id, p.startsAt);
  const last = await tx.alert.findFirst({ where: { programmeId: p.id, kind, key: { startsWith: key } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  await again(tx, last, now);
}

/**
 * A break on the way, said or taken back: "arrived?" is asked at `at` now. Nobody has seen it yet: its time
 * moves. Somebody has: it is settled ("so much longer") and asked again then. The caller holds the lock on the programme.
 */
export async function putOffArrived(tx: Tx, p: { id: string; startsAt: Date; reachAt: Date | null; endsAt: Date }, at: Date, d: Doer, minutes: number, now: Date) {
  const a = await tx.alert.findFirst({ where: { programmeId: p.id, kind: "arrivedYet", state: "open", key: { startsWith: arrivedYetKey(p.id, dueAt(p)) } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], include: { deliveries: { select: { sentAt: true, pushedAt: true, claimedAt: true } } } });
  if (!a) return;
  const facts = a.facts as Prisma.JsonObject;
  // "Fifteen minutes more" said before keeps its later time.
  const sendFrom = facts.waited && a.sendFrom > at ? a.sendFrom : at;
  const expiresAt = new Date(Math.max(sendFrom.getTime(), p.endsAt.getTime()) + ANSWER_FOR_MS);
  // The worker may take one to send just now: that one stays, and counts as seen.
  if (!a.deliveries.some((x) => x.sentAt || x.pushedAt || x.claimedAt) && (await tx.alertDelivery.deleteMany({ where: { alertId: a.id, sentAt: null, pushedAt: null, claimedAt: null } })).count === a.deliveries.length) {
    await tx.alert.update({ where: { id: a.id }, data: { sendFrom, expiresAt } });
    return;
  }
  if (sendFrom <= now) return;
  await settleAlerts(tx, { programmeId: p.id }, ["arrivedYet"], d, { type: "later", value: minutes });
  await tx.alert.createMany({ data: [{ key: nextRound(a.key), kind: a.kind, programmeId: p.id, facts: { ...facts, onTime: sendFrom <= dueAt(p) && facts.onTime } as Prisma.InputJsonObject, sendFrom, expiresAt }], skipDuplicates: true });
}

/** The same for "landed?" of one flight or train. */
export async function askLandedAgain(tx: Tx, l: { id: string; arrivesAt: Date }, now = new Date()) {
  await again(tx, await tx.alert.findFirst({ where: { kind: "landedYet", key: { startsWith: landedYetKey(l.id, l.arrivesAt) } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }), now);
}

async function again(tx: Tx, last: Awaited<ReturnType<Tx["alert"]["findFirst"]>>, now: Date) {
  const sendFrom = new Date(now.getTime() + ASK_AGAIN_MIN * 60_000);
  if (!last || last.state === "open" || last.expiresAt <= sendFrom) return;
  await tx.alert.createMany({
    data: [{ key: nextRound(last.key), kind: last.kind, programmeId: last.programmeId, facts: { ...(last.facts as Prisma.JsonObject), markedAt: null } as Prisma.InputJsonObject, sendFrom, expiresAt: last.expiresAt }],
    skipDuplicates: true,
  });
}
