import "server-only";
import { prisma } from "@/lib/db";
import { readChanges, type FieldChange } from "@/lib/programme-changes";
import { actorName } from "@/lib/hidden-admin";

export interface ChangeLogEntry {
  id: string;
  at: Date;
  /** Who did it; "System" for the app itself; null when only the Global Administrator may see the name. */
  actor: string | null;
  summary: string;
  /** A programme edit: each field with its old and new value (src/lib/programme-changes.ts). */
  changes: FieldChange[];
}

/** Audit actions that only read something: not changes to the plan. */
const READ_ONLY_ACTIONS = ["attachment.view", "ticket.view"];

/**
 * What changed in a set of programmes, their journeys or invitations, newest first (the day sheet's change log).
 * Built from the audit log, so it covers every edit, status change, extension, travel leg and pickup step.
 * The caller has already checked that the user may see these records.
 */
export async function changeLog(ids: { programmeIds?: string[]; journeyIds?: string[]; invitationIds?: string[] }, viewerRole: string | null, limit = 60): Promise<ChangeLogEntry[]> {
  const groups = [
    { entityType: "programme", list: ids.programmeIds ?? [] },
    { entityType: "journey", list: ids.journeyIds ?? [] },
    { entityType: "invitation", list: ids.invitationIds ?? [] },
  ].filter((g) => g.list.length > 0);
  if (groups.length === 0) return [];
  const rows = await prisma.auditLog.findMany({
    where: {
      action: { notIn: READ_ONLY_ACTIONS },
      OR: groups.map((g) => ({ entityType: g.entityType, entityId: { in: g.list } })),
    },
    select: { id: true, createdAt: true, summary: true, data: true, actor: { select: { name: true, role: true } } },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return rows.map((r) => ({ id: r.id, at: r.createdAt, actor: r.actor ? actorName(r.actor, viewerRole) : "System", summary: r.summary, changes: readChanges(r.data) }));
}
