import { createHash } from "node:crypto";
import { NextResponse, connection } from "next/server";
import { EVERYONE, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { READ_ONLY_AUDIT_ACTIONS } from "@/lib/audit-actions";

// Change marker for open pages (see LiveRefresh). Signed-in users only. Returns an opaque value
// that changes when anything is saved, or a notification arrives for this user, and nothing else.
export async function GET() {
  await connection(); // request time only, never prerendered at build
  let user;
  try {
    user = await authorize(EVERYONE);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const [lastChange, lastNotice] = await Promise.all([
    prisma.auditLog.findFirst({ where: { action: { notIn: READ_ONLY_AUDIT_ACTIONS } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } }), // newest first; reads are skipped
    prisma.notification.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { id: true, readAt: true } }),
  ]);
  const raw = `${lastChange?.id ?? "-"}.${lastNotice?.id ?? "-"}.${lastNotice?.readAt ? 1 : 0}`;
  const v = createHash("sha256").update(raw).digest("base64url").slice(0, 22); // opaque: no ids or times leak
  return NextResponse.json({ v }, { headers: { "Cache-Control": "no-store, private" } });
}
