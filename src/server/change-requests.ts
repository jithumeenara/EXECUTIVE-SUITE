import "server-only";
import type { CurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { USER_MANAGERS } from "@/lib/permissions";
import { slotText } from "@/lib/slot-text";
import { parseDateKey, todayKey } from "@/lib/time";
import type { OfficialFields } from "@/lib/change-requests";

type Db = Pick<typeof prisma, "executiveAssignment" | "user" | "approvalDelegation">;

const notBanned = [{ banned: false }, { banned: null }];

/**
 * Loans of the right to approve in force today (src/lib/approval-delegation.ts): not ended, today
 * within its IST days, and the person still an active PA and a backup PA of that executive.
 */
function lentToday(where: { userId?: string; executiveId?: string }) {
  const day = parseDateKey(todayKey())!;
  return {
    ...where,
    endedAt: null,
    startsOn: { lte: day },
    endsOn: { gte: day },
    user: { role: "pa", deletedAt: null, OR: notBanned },
    executive: { pas: { some: { role: "BACKUP" as const, ...(where.userId ? { userId: where.userId } : {}) } } },
  };
}

/** The executive's own Primary PA (not a loan): may lend the right to approve. */
export async function isPrimaryPa(user: Pick<CurrentUser, "id" | "role">, executiveId: string, db: Db = prisma): Promise<boolean> {
  if (user.role !== "pa") return false;
  return (await db.executiveAssignment.findFirst({ where: { executiveId, userId: user.id, role: "PRIMARY" }, select: { id: true } })) !== null;
}

/**
 * Who may approve schedule changes (and money) for this executive: Global Admin, Admin (Lead PA),
 * the executive's Primary PA, or a backup PA who holds the right on loan today.
 */
export async function isScheduleApprover(user: Pick<CurrentUser, "id" | "role">, executiveId: string, db: Db = prisma): Promise<boolean> {
  if (USER_MANAGERS.includes(user.role)) return true;
  if (user.role !== "pa") return false;
  if (await isPrimaryPa(user, executiveId, db)) return true;
  // With a person given, lentToday also asks that they are a backup PA of that executive now.
  return (await db.approvalDelegation.findFirst({ where: lentToday({ userId: user.id, executiveId }), select: { id: true } })) !== null;
}

/** People to tell about a new request: the Primary PA and the Admins (Lead PA); the Global Admin only if there is nobody else. */
export async function approverIds(executiveId: string, db: Db = prisma, except?: string): Promise<string[]> {
  const [primary, admins, loans] = await Promise.all([
    db.executiveAssignment.findMany({ where: { executiveId, role: "PRIMARY", user: { role: "pa", OR: notBanned } }, select: { userId: true } }),
    db.user.findMany({ where: { role: "admin", OR: notBanned }, select: { id: true } }),
    db.approvalDelegation.findMany({ where: lentToday({ executiveId }), select: { userId: true } }),
  ]);
  const backups = loans.length ? await db.executiveAssignment.findMany({ where: { executiveId, role: "BACKUP", userId: { in: loans.map((l) => l.userId) } }, select: { userId: true } }) : [];
  let ids = [...new Set([...primary.map((p) => p.userId), ...admins.map((a) => a.id), ...backups.map((b) => b.userId)])].filter((id) => id !== except);
  if (ids.length === 0) {
    const owners = await db.user.findMany({ where: { role: "superadmin", OR: [{ banned: false }, { banned: null }] }, select: { id: true } });
    ids = owners.map((o) => o.id).filter((id) => id !== except);
  }
  return ids;
}

/** Executives whose requests this user may decide; null means every executive. */
export async function approvableExecutiveIds(user: CurrentUser): Promise<string[] | null> {
  if (USER_MANAGERS.includes(user.role)) return null;
  if (user.role !== "pa") return [];
  const [rows, loans] = await Promise.all([
    prisma.executiveAssignment.findMany({ where: { userId: user.id, role: "PRIMARY" }, select: { executiveId: true } }),
    prisma.approvalDelegation.findMany({ where: lentToday({ userId: user.id }), select: { executiveId: true } }),
  ]);
  return [...new Set([...rows.map((r) => r.executiveId), ...loans.map((l) => l.executiveId)])];
}

/** "Fri 11 Dec, 11:30–12:30 (1 h)", for forms and the audit log (alerts use slotText in each person's language). */
export function describeSlot(f: Pick<OfficialFields, "officialStart" | "officialEnd">): string {
  return slotText(f, "en");
}
