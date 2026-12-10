import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";

// Change marker for open pages (see LiveRefresh). Signed-in users only. Returns an opaque value
// that changes when anything is saved, or a notification arrives for this user, and nothing else.
export async function GET() {
  let user;
  try {
    user = await authorize();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const [lastChange, lastNotice] = await Promise.all([
    prisma.auditLog.findFirst({ orderBy: { id: "desc" }, select: { id: true } }), // UUIDv7: newest first
    prisma.notification.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { id: true, readAt: true } }),
  ]);
  const raw = `${lastChange?.id ?? "-"}.${lastNotice?.id ?? "-"}.${lastNotice?.readAt ? 1 : 0}`;
  const v = createHash("sha256").update(raw).digest("base64url").slice(0, 22); // opaque: no ids or times leak
  return NextResponse.json({ v }, { headers: { "Cache-Control": "no-store, private" } });
}
