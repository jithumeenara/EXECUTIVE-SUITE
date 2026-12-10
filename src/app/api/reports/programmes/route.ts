import { NextResponse, type NextRequest } from "next/server";
import { MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { formatTime, istDateKey, istMonthRange } from "@/lib/time";

export async function GET(request: NextRequest) {
  let user;
  try {
    user = await authorize(MANAGERS);
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const month = request.nextUrl.searchParams.get("month") ?? "";
  const exec = request.nextUrl.searchParams.get("exec") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month) || !/^[0-9a-f-]{36}$/i.test(exec)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    await assertExecutiveVisible(user, exec);
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const range = istMonthRange(month);
  const rows = await prisma.programme.findMany({
    where: { executiveId: exec, officialStart: { gte: range.start, lt: range.end } },
    include: { venue: { select: { name: true, district: true } } },
    orderBy: { officialStart: "asc" },
  });
  const csv = toCsv([
    ["Date", "Start", "End", "Expected end", "Title", "Venue", "District", "Status", "Organiser", "Organiser phone"],
    ...rows.map((p) => [
      istDateKey(p.officialStart),
      formatTime(p.officialStart),
      formatTime(p.officialEnd),
      p.expectedEnd ? formatTime(p.expectedEnd) : "",
      p.title,
      p.venue?.name ?? "",
      p.venue?.district ?? "",
      PROGRAMME_STATUS[p.status].label,
      p.organiserName ?? "",
      p.organiserPhone ?? "",
    ]),
  ]);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="executive-suite-programmes-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
