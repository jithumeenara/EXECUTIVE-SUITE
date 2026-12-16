import "server-only";
import { audit, type Tx } from "@/lib/audit";
import { AuthorizationError } from "@/lib/authz-error";
import type { ScheduleRange, TravelScope } from "@/lib/staff-access";

// A staff member's login (Settings → Staff → the person): what it may see and do. Only the Global
// Administrator calls this (settings/staff/login-actions.ts), inside a transaction that holds
// lockAccountChanges.

export interface AccessInput {
  range: ScheduleRange;
  travel: TravelScope;
  markTrips: boolean;
  markProgrammes: boolean;
  seeContacts: boolean;
  /** The login is a PA account for the chosen executives instead of a limited staff login. */
  worksAsPa: boolean;
  executiveIds: string[];
}

const RANGE_TEXT: Record<ScheduleRange, string> = { TODAY: "today", TODAY_TOMORROW: "today and tomorrow", ALL: "all days" };

/** One line for the audit log (no personal data). */
export function describeAccess(a: AccessInput, executives: string[]): string {
  const who = `for ${executives.join(", ")}`;
  if (a.worksAsPa) return `works as a PA ${who}`;
  return [
    `schedule: ${RANGE_TEXT[a.range]}`,
    a.travel === "ALL" ? "all trips" : "own trips",
    a.markTrips && "marks own trips",
    a.markProgrammes && "marks programmes",
    a.seeContacts && "sees programme contacts",
    who,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Writes the access of a login. Two shapes, each with one source of truth:
 * - limited: role "staff" + StaffAccess (with its executives); no PA assignments or extra rights;
 * - works as a PA: role "pa" + ExecutiveAssignment; no StaffAccess.
 * Returns whether the role changed (then the person is signed out everywhere).
 */
export async function applyStaffAccess(tx: Tx, actorId: string, userId: string, input: AccessInput): Promise<{ roleChanged: boolean }> {
  const user = await tx.user.findUnique({ where: { id: userId }, select: { name: true, role: true, deletedAt: true } });
  if (!user || user.deletedAt || (user.role !== "staff" && user.role !== "pa")) throw new AuthorizationError("This login can no longer be changed here. Reload the page.");
  const executives = await tx.executive.findMany({ where: { id: { in: input.executiveIds }, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  if (executives.length === 0 || executives.length !== new Set(input.executiveIds).size) throw new AuthorizationError("Choose the executives from the list.");
  const ids = executives.map((e) => e.id);
  const role = input.worksAsPa ? "pa" : "staff";

  if (input.worksAsPa) {
    await tx.staffAccess.deleteMany({ where: { userId } });
    await tx.executiveAssignment.deleteMany({ where: { userId, executiveId: { notIn: ids } } });
    // Already assigned (also as Primary PA): kept as it is.
    await tx.executiveAssignment.createMany({ data: ids.map((executiveId) => ({ userId, executiveId, role: "BACKUP" as const })), skipDuplicates: true });
  } else {
    await tx.executiveAssignment.deleteMany({ where: { userId } });
    await tx.accessGrant.deleteMany({ where: { userId } });
    const flags = { range: input.range, travel: input.travel, markTrips: input.markTrips, markProgrammes: input.markProgrammes, seeContacts: input.seeContacts };
    await tx.staffAccess.upsert({ where: { userId }, create: { userId, ...flags }, update: flags });
    await tx.staffAccessExecutive.deleteMany({ where: { userId } });
    await tx.staffAccessExecutive.createMany({ data: ids.map((executiveId) => ({ userId, executiveId })) });
  }
  const roleChanged = user.role !== role;
  if (roleChanged) await tx.user.update({ where: { id: userId }, data: { role } });
  await audit(tx, { actorId, action: "staff.access", entityType: "user", entityId: userId, summary: `Access of ${user.name}: ${describeAccess(input, executives.map((e) => e.name))}${roleChanged ? "; signed out everywhere" : ""}` });
  return { roleChanged };
}
