import "server-only";
import { prisma } from "@/lib/db";

export interface ChangeLogEntry {
  id: string;
  at: Date;
  actor: string;
  summary: string;
}

/** Audit actions that only read something: not changes to the plan. */
const READ_ONLY_ACTIONS = ["attachment.view"];

/**
 * What changed in a set of programmes, their journeys or invitations, newest first (the day sheet's change log).
 * Built from the audit log, so it covers every edit, status change, extension, travel leg and pickup step.
 * The caller has already checked that the user may see these records.
 */
export async function changeLog(ids: { programmeIds?: string[]; journeyIds?: string[]; invitationIds?: string[] }, limit = 60): Promise<ChangeLogEntry[]> {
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
    select: { id: true, createdAt: true, summary: true, actor: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return rows.map((r) => ({ id: r.id, at: r.createdAt, actor: r.actor?.name ?? "System", summary: r.summary }));
}
