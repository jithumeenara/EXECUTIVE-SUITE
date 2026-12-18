import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { READ_ONLY_AUDIT_ACTIONS } from "@/lib/audit-actions";

/** Changes when anything is saved, or a notification arrives for this user. Opaque: no ids or times leak. */
export async function liveMarker(userId: string): Promise<string> {
  const [lastChange, lastNotice] = await Promise.all([
    prisma.auditLog.findFirst({ where: { action: { notIn: READ_ONLY_AUDIT_ACTIONS } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } }), // newest first; reads are skipped
    prisma.notification.findFirst({ where: { userId }, orderBy: { createdAt: "desc" }, select: { id: true, readAt: true } }),
  ]);
  return createHash("sha256").update(`${lastChange?.id ?? "-"}.${lastNotice?.id ?? "-"}.${lastNotice?.readAt ? 1 : 0}`).digest("base64url").slice(0, 22);
}
