import "server-only";
import type { CurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { USER_MANAGERS } from "@/lib/permissions";
import { formatDay, formatDuration, formatTime, minutesBetween } from "@/lib/time";
import type { OfficialFields } from "@/lib/change-requests";

type Db = Pick<typeof prisma, "executiveAssignment" | "user">;

/** Who may approve schedule changes for this executive: Global Admin, Admin (Lead PA), or the executive's Primary PA. */
export async function isScheduleApprover(user: Pick<CurrentUser, "id" | "role">, executiveId: string, db: Db = prisma): Promise<boolean> {
  if (USER_MANAGERS.includes(user.role)) return true;
  if (user.role !== "pa") return false;
  const primary = await db.executiveAssignment.findFirst({ where: { executiveId, userId: user.id, role: "PRIMARY" }, select: { id: true } });
  return primary !== null;
}

/** People to tell about a new request: the Primary PA and the Admins (Lead PA); the Global Admin only if there is nobody else. */
export async function approverIds(executiveId: string, db: Db = prisma, except?: string): Promise<string[]> {
  const [primary, admins] = await Promise.all([
    db.executiveAssignment.findMany({ where: { executiveId, role: "PRIMARY", user: { role: "pa", OR: [{ banned: false }, { banned: null }] } }, select: { userId: true } }),
    db.user.findMany({ where: { role: "admin", OR: [{ banned: false }, { banned: null }] }, select: { id: true } }),
  ]);
  let ids = [...new Set([...primary.map((p) => p.userId), ...admins.map((a) => a.id)])].filter((id) => id !== except);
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
  const rows = await prisma.executiveAssignment.findMany({ where: { userId: user.id, role: "PRIMARY" }, select: { executiveId: true } });
  return rows.map((r) => r.executiveId);
}

/** "Fri 11 Dec, 11:30–12:30 (1 h)". */
export function describeSlot(f: Pick<OfficialFields, "officialStart" | "officialEnd">): string {
  return `${formatDay(f.officialStart)}, ${formatTime(f.officialStart)}–${formatTime(f.officialEnd)} (${formatDuration(minutesBetween(f.officialStart, f.officialEnd))})`;
}
