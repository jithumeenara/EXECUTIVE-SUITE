import "server-only";
import { prisma } from "@/lib/db";
import { USER_MANAGERS, type Role } from "@/lib/permissions";

/**
 * Executives this person may see; null means every executive. The one rule used by the web app
 * (authz.visibleExecutiveIds, cached per request) and by the Telegram bot (no web request).
 */
export async function executiveIdsFor(user: { id: string; role: Role }): Promise<string[] | null> {
  if (USER_MANAGERS.includes(user.role)) return null;
  if (user.role === "pa") {
    const rows = await prisma.executiveAssignment.findMany({ where: { userId: user.id }, select: { executiveId: true } });
    return rows.map((r) => r.executiveId);
  }
  if (user.role === "staff") {
    // A staff login: the executives the Global Administrator chose in Settings → Staff.
    const rows = await prisma.staffAccessExecutive.findMany({ where: { userId: user.id }, select: { executiveId: true } });
    return rows.map((r) => r.executiveId);
  }
  const own = await prisma.executive.findMany({ where: { userId: user.id }, select: { id: true } });
  return own.map((e) => e.id);
}
