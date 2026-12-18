import { NextResponse, type NextRequest } from "next/server";
import { SYSTEM_ADMINS, authorize } from "@/lib/authz";
import { auditVisibleTo } from "@/server/hidden-admin";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { auditWhere, parseAuditFilter } from "@/lib/audit-filter";
import { toCsv } from "@/lib/csv";
import { formatDateTime, todayKey } from "@/lib/time";

const MAX_ROWS = 10_000;

// Route Handlers are public endpoints: authorise inside. The export itself is recorded in the audit log.
export async function GET(request: NextRequest) {
  let user;
  try {
    user = await authorize(SYSTEM_ADMINS);
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const filter = parseAuditFilter((k) => request.nextUrl.searchParams.get(k) ?? undefined);
  const rows = await prisma.auditLog.findMany({
    where: { AND: [auditWhere(filter), await auditVisibleTo(user.role)] },
    include: { actor: { select: { name: true, email: true } } },
    orderBy: { id: "desc" },
    take: MAX_ROWS,
  });
  await audit(prisma, {
    actorId: user.id,
    action: "audit.export",
    entityType: "audit",
    summary: `Exported ${rows.length} audit entries${Object.values(filter).some(Boolean) ? " (filtered)" : ""}`,
    data: { ...filter },
  });
  const csv = toCsv([
    ["Time (IST)", "Person", "Email", "Action", "Type", "Item id", "Summary", "IP address"],
    ...rows.map((r) => [formatDateTime(r.createdAt), r.actor?.name ?? "System", r.actor?.email ?? "", r.action, r.entityType, r.entityId ?? "", r.summary, r.ipAddress ?? ""]),
  ]);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="executive-suite-audit-${todayKey()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
