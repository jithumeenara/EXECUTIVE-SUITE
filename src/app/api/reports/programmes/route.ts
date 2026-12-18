import { connection } from "next/server";
import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { formatTime, istDateKey, istMonthRange, addDaysKey } from "@/lib/time";
import { XLSX_TYPE, toXlsx } from "@/lib/xlsx";
import { contactLabel } from "@/lib/programme-contacts";
import { contactsFor } from "@/server/programme-contacts";
import { EXPORT_MAX_ROWS, MONTH_KEY, countProgrammes, findProgrammes, monthKeyShift, parseProgrammeFilter } from "@/server/reports";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEADER = ["Date", "Start", "End", "Expected end", "Title", "Venue", "District", "Status", "Contacts", "Minutes added"];

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * The programme list as CSV or Excel.
 * Either ?month=YYYY-MM or ?from=&to=&status=&q=, always with ?exec=<id>; &format=csv|xlsx (csv by default).
 */
export async function GET(request: NextRequest) {
  await connection();
  let user;
  try {
    user = await authorize(MANAGERS);
  } catch {
    return bad("Forbidden", 403);
  }
  const params = request.nextUrl.searchParams;
  const exec = params.get("exec") ?? "";
  const format = params.get("format") ?? "csv";
  if (!UUID.test(exec) || (format !== "csv" && format !== "xlsx")) return bad("Bad request");

  // The older call (?month=) is the same as the first to the last day of that month.
  const month = params.get("month");
  if (month !== null && (!MONTH_KEY.test(month) || +month.slice(5) < 1 || +month.slice(5) > 12)) return bad("Bad request");
  const raw: Record<string, string | string[] | undefined> = { status: params.getAll("status"), q: params.get("q") ?? undefined, page: "1" };
  if (month) {
    const r = istMonthRange(month);
    raw.from = `${month}-01`;
    raw.to = addDaysKey(`${monthKeyShift(r.year, r.month, 1)}-01`, -1);
  } else {
    if (!params.get("from") || !params.get("to")) return bad("Bad request");
    raw.from = params.get("from") ?? undefined;
    raw.to = params.get("to") ?? undefined;
  }
  const parsed = parseProgrammeFilter(raw);
  if (!parsed.ok) return bad("Bad request");
  const filter = parsed.filter;

  try {
    await assertExecutiveVisible(user, exec);
  } catch {
    return bad("Forbidden", 403);
  }

  const total = await countProgrammes(exec, filter, user);
  if (total > EXPORT_MAX_ROWS) return bad(`Too many programmes (${total}). A file holds at most ${EXPORT_MAX_ROWS}: narrow the dates or filters.`);
  const rows = await findProgrammes(exec, filter, { skip: 0, take: EXPORT_MAX_ROWS }, user);
  const contacts = await contactsFor(rows.map((p) => p.id));
  const table = [
    HEADER,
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
      p.minutesAdded,
    ]),
  ];

  // The file holds contact phones, so each download is recorded (who, which days, how many; no phones).
  await audit(prisma, {
    actorId: user.id,
    action: "report.export",
    entityType: "executive",
    entityId: exec,
    summary: `Downloaded the programme list ${filter.from} to ${filter.to} (${rows.length} programmes, with contacts, ${format})`,
    data: { from: filter.from, to: filter.to, statuses: filter.statuses, count: rows.length, format },
  });

  const name = month ? `executive-suite-programmes-${month}` : `executive-suite-programmes-${filter.from}_${filter.to}`;
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (format === "xlsx") {
    const file = toXlsx([{ name: "Programmes", rows: table, widths: [12, 8, 8, 12, 36, 28, 18, 14, 48, 14] }]);
    return new NextResponse(new Uint8Array(file), { headers: { ...headers, "Content-Type": XLSX_TYPE, "Content-Disposition": `attachment; filename="${name}.xlsx"` } });
  }
  return new NextResponse(toCsv(table), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` } });
}
