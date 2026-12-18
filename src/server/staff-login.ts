import "server-only";
import { audit, type Tx } from "@/lib/audit";
import { AuthorizationError } from "@/lib/authz-error";
import { dropTelegramLink } from "@/server/telegram/links";
import { istDateKey } from "@/lib/time";
import { ROLE_OF_KIND, type LoginKind, type ScheduleRange, type TravelScope } from "@/lib/staff-access";

// A staff member's login (Settings → Staff → the person): what it may see and do. Only the Global
// Administrator calls this (settings/staff/login-actions.ts), inside a transaction that holds
// lockAccountChanges.

export interface AccessInput {
  range: ScheduleRange;
  travel: TravelScope;
  markTrips: boolean;
  markProgrammes: boolean;
  seeContacts: boolean;
  kind: LoginKind;
  /** Limited logins only: the last day (IST date) it works; null = no end. */
  until: Date | null;
  /** For whom (not asked for an Admin, who works for every executive). */
  executiveIds: string[];
}

const RANGE_TEXT: Record<ScheduleRange, string> = { TODAY: "today", TODAY_TOMORROW: "today and tomorrow", ALL: "all days" };

/** One line for the audit log (no personal data). */
export function describeAccess(a: AccessInput, executives: string[]): string {
  if (a.kind === "admin") return "works as an Admin (Lead PA) for every executive";
  const who = `for ${executives.join(", ")}`;
  if (a.kind === "pa") return `works as a PA ${who}`;
  return [
    `schedule: ${RANGE_TEXT[a.range]}`,
    a.travel === "ALL" ? "all trips" : "own trips",
    a.markTrips && "marks own trips",
    a.markProgrammes && "marks programmes",
    a.seeContacts && "sees programme contacts",
    who,
    a.until && `until ${istDateKey(a.until)}`,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Writes the access of a login. Three shapes, each with one source of truth:
 * - limited: role "staff" + StaffAccess (with its executives); no PA assignments or extra rights;
 * - works as a PA: role "pa" + ExecutiveAssignment; no StaffAccess;
 * - works as an Admin: role "admin" alone, like any Admin (Lead PA).
 * When the role changes the person is signed out everywhere and their Telegram chats end, all or nothing.
 */
export async function applyStaffAccess(tx: Tx, actorId: string, userId: string, input: AccessInput): Promise<void> {
  const user = await tx.user.findUnique({ where: { id: userId }, select: { name: true, role: true, deletedAt: true } });
  if (!user || user.deletedAt || !Object.values<string | null>(ROLE_OF_KIND).includes(user.role)) throw new AuthorizationError("This login can no longer be changed here. Reload the page.");
  const admin = input.kind === "admin";
  const executives = admin ? [] : await tx.executive.findMany({ where: { id: { in: input.executiveIds }, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  if (!admin && (executives.length === 0 || executives.length !== new Set(input.executiveIds).size)) throw new AuthorizationError("Choose the executives from the list.");
  const ids = executives.map((e) => e.id);
  const role = ROLE_OF_KIND[input.kind];

  // Who loses their PA by this is written down too.
  const lost = await tx.executiveAssignment.findMany({ where: { userId, executiveId: { notIn: input.kind === "pa" ? ids : [] } }, select: { role: true, executive: { select: { name: true } } } });

  if (input.kind !== "limited") {
    await tx.staffAccess.deleteMany({ where: { userId } });
    await tx.executiveAssignment.deleteMany({ where: { userId, executiveId: { notIn: ids } } });
    // Already assigned (also as Primary PA): kept as it is.
    await tx.executiveAssignment.createMany({ data: ids.map((executiveId) => ({ userId, executiveId, role: "BACKUP" as const })), skipDuplicates: true });
  } else {
    await tx.executiveAssignment.deleteMany({ where: { userId } });
    await tx.accessGrant.deleteMany({ where: { userId } });
    const flags = { range: input.range, travel: input.travel, markTrips: input.markTrips, markProgrammes: input.markProgrammes, seeContacts: input.seeContacts, validUntil: input.until };
    await tx.staffAccess.upsert({ where: { userId }, create: { userId, ...flags }, update: flags });
    await tx.staffAccessExecutive.deleteMany({ where: { userId } });
    await tx.staffAccessExecutive.createMany({ data: ids.map((executiveId) => ({ userId, executiveId })) });
  }
  const roleChanged = user.role !== role;
  if (roleChanged) {
    await tx.user.update({ where: { id: userId }, data: { role } });
    await tx.session.deleteMany({ where: { userId } });
    await dropTelegramLink(userId, "role changed", actorId, tx);
  }
  const noLonger = lost.map((l) => `${l.executive.name}${l.role === "PRIMARY" ? " (primary)" : ""}`).sort();
  await audit(tx, { actorId, action: "staff.access", entityType: "user", entityId: userId, summary: `Access of ${user.name}: ${describeAccess(input, executives.map((e) => e.name))}${noLonger.length ? `; no longer PA of ${noLonger.join(", ")}` : ""}${roleChanged ? "; signed out everywhere" : ""}` });
}
