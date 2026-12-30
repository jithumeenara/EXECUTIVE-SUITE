import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { PRIVATE } from "@/lib/kinds";
import { maskDeep, maskPhones } from "@/lib/mask-phones";

// Who did what (REBUILD.md section 2). Every change writes one entry inside its own transaction.
// The name is stored as it was. Never phone numbers or secrets: write "phone changed".
// The table is append-only for the app's database role.

type Tx = Prisma.TransactionClient;

/** Somebody who did something: a login, a staff row without a login (Telegram), or the app itself. */
export type Actor = { kind: "user"; id: string; name: string } | { kind: "staff"; id: string; name: string } | { kind: "app" };
export type Channel = "app" | "telegram" | "system";

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  /** For an edit: the old values of what changed. */
  before?: Prisma.InputJsonValue;
  /** For an edit: the new values of what changed. */
  after?: Prisma.InputJsonValue;
  /** It is, or was until now, about a private programme that cannot be looked up any more. */
  secret?: boolean;
  /** Of a private programme that is deleted: its promises and tickets, whose older lines stay covered too. */
  covers?: string[];
}

const KIND = { select: { kind: true } } as const;
/** A private programme, or a promise or ticket of one: the history says only that something was done. */
async function isSecret(tx: Tx, e: AuditEntry): Promise<boolean> {
  if (e.secret) return true;
  if (!e.entityId) return false;
  const where = { id: e.entityId };
  if (e.entityType === "programme") return (await tx.programme.findUnique({ where, ...KIND }))?.kind === PRIVATE;
  if (e.entityType === "todo") return (await tx.todo.findUnique({ where, select: { programme: KIND } }))?.programme?.kind === PRIVATE;
  if (e.entityType !== "ticket") return false;
  const l = await tx.tripLeg.findUnique({ where, select: { trip: { select: { programme: KIND } }, cancelledFor: KIND } });
  return (l?.trip?.programme ?? l?.cancelledFor)?.kind === PRIVATE;
}

export async function audit(tx: Tx, actor: Actor, channel: Channel, given: AuditEntry) {
  // "kind" on a deleted one lets its older lines stay covered (coveredHistory).
  const entry = (await isSecret(tx, given)) ? { ...given, summary: `Private programme (${given.action})`, before: given.action === "programme.delete" ? { kind: PRIVATE, covers: given.covers ?? [] } : undefined, after: undefined } : given;
  await tx.auditLog.create({
    data: {
      actorKind: actor.kind,
      actorId: actor.kind === "user" ? actor.id : null,
      actorStaffId: actor.kind === "staff" ? actor.id : null,
      actorName: actor.kind === "app" ? null : actor.name.slice(0, 200),
      channel,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      // What people typed may hold a number.
      summary: maskPhones(entry.summary).slice(0, 500),
      before: maskDeep(entry.before),
      after: maskDeep(entry.after),
    },
  });
}

/** Something the app did by itself (shown as "ആപ്പ്"). */
export const appAudit = (tx: Tx, entry: AuditEntry) => audit(tx, { kind: "app" }, "system", entry);
