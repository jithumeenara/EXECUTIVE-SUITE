import "server-only";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { GLOBAL_ADMIN_ROLE, seesGlobalAdmin } from "@/lib/hidden-admin";

// The audit log without the Global Administrator, for everybody else (rules: src/lib/hidden-admin.ts).

/** Accounts that are, or once were, the Global Administrator's (one today; a handed-over role leaves the old id as Admin). */
async function globalAdminIds(): Promise<string[]> {
  return (await prisma.user.findMany({ where: { role: GLOBAL_ADMIN_ROLE }, select: { id: true } })).map((u) => u.id);
}

/**
 * Audit entries this viewer may see: for anybody but the Global Administrator, none that the Global
 * Administrator made and none about their account. Put it in the query's `AND`.
 */
export async function auditVisibleTo(viewerRole: string | null | undefined): Promise<Prisma.AuditLogWhereInput> {
  if (seesGlobalAdmin(viewerRole)) return {};
  const ids = await globalAdminIds();
  if (ids.length === 0) return {};
  return { AND: [{ OR: [{ actorId: null }, { actorId: { notIn: ids } }] }, { OR: [{ entityType: { not: "user" } }, { entityId: null }, { entityId: { notIn: ids } }] }] };
}
