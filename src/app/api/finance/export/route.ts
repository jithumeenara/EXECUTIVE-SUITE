import { connection, NextResponse, type NextRequest } from "next/server";
import { MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { monthStartOf } from "@/lib/month-close";
import { formatMonth } from "@/lib/time";
import { XLSX_TYPE, toXlsx } from "@/lib/xlsx";
import { getDictionary } from "@/i18n/server";
import { getMonthStatement } from "@/server/finance";
import { statementCsvRows, statementSheets } from "@/server/finance-export";

const NO_STORE = { "Cache-Control": "no-store, private" };

// Route Handlers are public endpoints: authorise inside, like Server Actions. Same scope as the page.
export async function GET(request: NextRequest) {
  await connection();
  let user;
  try {
    user = await authorize(MANAGERS);
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
  }
  const params = request.nextUrl.searchParams;
  const month = params.get("month") ?? "";
  const exec = params.get("exec") ?? "";
  const format = params.get("format") === "xlsx" ? "xlsx" : "csv";
  if (!monthStartOf(month) || !/^[0-9a-f-]{36}$/i.test(exec)) return NextResponse.json({ error: "Bad request" }, { status: 400, headers: NO_STORE });
  try {
    await assertExecutiveVisible(user, exec);
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
  }
  const executive = await prisma.executive.findUnique({ where: { id: exec }, select: { name: true } });
  if (!executive) return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });

  const t = (await getDictionary()).money;
  const [y, m] = month.split("-").map(Number);
  const st = await getMonthStatement(exec, y, m - 1, undefined, { id: user.id, role: user.role, anAdmin: (await getDictionary()).common.anAdmin });
  const who = { executive: executive.name, month: formatMonth(y, m - 1) };
  await audit(prisma, { actorId: user.id, action: "finance.export", entityType: "executive", entityId: exec, summary: `Downloaded the statement for ${month} (${format})` });

  const name = `executive-suite-finance-${month}`;
  if (format === "xlsx") {
    return new NextResponse(new Uint8Array(toXlsx(statementSheets(st, t, who))), {
      headers: { ...NO_STORE, "Content-Type": XLSX_TYPE, "Content-Disposition": `attachment; filename="${name}.xlsx"`, "X-Content-Type-Options": "nosniff" },
    });
  }
  return new NextResponse(toCsv(statementCsvRows(st, t, who)), {
    headers: { ...NO_STORE, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"`, "X-Content-Type-Options": "nosniff" },
  });
}
