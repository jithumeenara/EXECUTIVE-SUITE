import { connection } from "next/server";
import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { formatTime, istDateKey, istMonthRange } from "@/lib/time";
import { contactLabel } from "@/lib/programme-contacts";
import { contactsFor } from "@/server/programme-contacts";

export async function GET(request: NextRequest) {
  await connection();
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
  const contacts = await contactsFor(rows.map((p) => p.id));
  const csv = toCsv([
    ["Date", "Start", "End", "Expected end", "Title", "Venue", "District", "Status", "Contacts"],
    ...rows.map((p) => [
      istDateKey(p.officialStart),
      formatTime(p.officialStart),
      formatTime(p.officialEnd),
      p.expectedEnd ? formatTime(p.expectedEnd) : "",
      p.title,
      p.venue?.name ?? "",
      p.venue?.district ?? "",
      PROGRAMME_STATUS[p.status].label,
      (contacts.get(p.id) ?? []).map((c) => `${contactLabel(c)}${c.phone ? `: ${c.phone}` : ""}`).join("; "),
    ]),
  ]);
  // The file holds contact phones, so each download is recorded (who, which month; no phones).
  await audit(prisma, { actorId: user.id, action: "report.export", entityType: "executive", entityId: exec, summary: `Downloaded the programme list for ${month} (${rows.length} programmes, with contacts)` });
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="executive-suite-programmes-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
