import { connection } from "next/server";
import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { XLSX_TYPE, toXlsx, type Cell } from "@/lib/xlsx";
import { MONTH_KEY, expenseReport } from "@/server/reports";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
const rupees = (paise: number) => Math.round(paise) / 100;

/** Approved expenses of one month by category, by month (last six) and by person: ?month=YYYY-MM&exec=<id>&format=csv|xlsx. */
export async function GET(request: NextRequest) {
  await connection();
  let user;
  try {
    user = await authorize(MANAGERS);
  } catch {
    return bad("Forbidden", 403);
  }
  const params = request.nextUrl.searchParams;
  const month = params.get("month") ?? "";
  const exec = params.get("exec") ?? "";
  const format = params.get("format") ?? "csv";
  if (!MONTH_KEY.test(month) || +month.slice(5) < 1 || +month.slice(5) > 12 || !UUID.test(exec) || (format !== "csv" && format !== "xlsx")) return bad("Bad request");
  try {
    await assertExecutiveVisible(user, exec);
  } catch {
    return bad("Forbidden", 403);
  }
  const r = await expenseReport(exec, month, { role: user.role, anAdmin: (await getDictionary()).common.anAdmin });
  const sheets = [
    { name: "By category", rows: [["Category", "Approved expenses", "Amount (INR)"], ...r.byCategory.map((c) => [c.key, c.count, rupees(c.paise)] as Cell[]), ["Total", r.count, rupees(r.totalPaise)]] as Cell[][], widths: [22, 18, 16] },
    { name: "By month", rows: [["Month", "Approved expenses", "Amount (INR)"], ...r.byMonth.map((m) => [m.key, m.count, rupees(m.paise)] as Cell[])] as Cell[][], widths: [12, 18, 16] },
    { name: "By person", rows: [["Spent by", "Approved expenses", "Amount (INR)"], ...r.byPerson.map((p) => [p.kind === "office" ? "Office" : p.name, p.count, rupees(p.paise)] as Cell[])] as Cell[][], widths: [30, 18, 16] },
  ];
  await audit(prisma, { actorId: user.id, action: "report.export", entityType: "executive", entityId: exec, summary: `Downloaded the expense report for ${month} (${r.count} approved expenses, ${format})`, data: { month, count: r.count, format } });
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const name = `executive-suite-expenses-${month}`;
  if (format === "xlsx") return new NextResponse(new Uint8Array(toXlsx(sheets)), { headers: { ...headers, "Content-Type": XLSX_TYPE, "Content-Disposition": `attachment; filename="${name}.xlsx"` } });
  const csv = toCsv(sheets.flatMap((s, i) => [...(i ? [[]] : []), [s.name], ...s.rows]));
  return new NextResponse(csv, { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` } });
}
