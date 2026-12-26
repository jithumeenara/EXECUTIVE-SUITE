import { connection, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/authz";
import { getDictionary } from "@/i18n/server";
import { periodOf, readReportQuery } from "@/lib/report-params";
import { answersSheets, daySheetSheets, fundsSheets, onTimeSheets, programmesSheets } from "@/lib/report-sheets";
import { toXlsx, XLSX_TYPE, type Sheet } from "@/lib/xlsx";
import { todayKey } from "@/lib/time";
import { getMember } from "@/server/member";
import { takeDownload } from "@/server/report-limit";
import { answersReport, daySheet, fundsReport, onTimeReport, programmesReport } from "@/server/reports";

// The Excel file of one report (the PDF is the browser's own "Save as PDF" of the report page).
// Only after sign-in; every office login may read the reports. The query is checked strictly.
// No phone number, ticket number or private programme is in any file.

const say = (status: number, text: string) => new Response(text, { status, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: NextRequest) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return say(401, "Sign in");
  const today = todayKey();
  const q = readReportQuery(request.nextUrl.searchParams, today, true);
  if (!q || !q.r) return say(400, "Bad request");
  if (!takeDownload(user.id)) return say(429, "Too many downloads");

  const now = new Date();
  const t = await getDictionary();
  const w = t.reports;
  const member = await getMember();
  const term = member ? { from: member.from, to: member.to } : null;
  const period = periodOf(q.p, q.at, today, term);

  let sheets: Sheet[];
  let name: string;
  try {
    if (q.r === "day") {
      sheets = daySheetSheets(await daySheet(q.d, now), w, t);
      name = q.d;
    } else {
      if (!period || !term) return say(404, "Not found");
      name = `${period.from}_${period.to}`;
      if (q.r === "programmes") sheets = programmesSheets(await programmesReport(period, now), w, t);
      else if (q.r === "ontime") sheets = onTimeSheets(await onTimeReport(period, now), w);
      else if (q.r === "funds") sheets = fundsSheets(await fundsReport(period, term, today), w);
      else sheets = answersSheets(await answersReport(period), w, t);
    }
  } catch (err) {
    console.error("Report failed:", err instanceof Error ? err.message : err);
    return say(500, "The report could not be made");
  }
  const file = toXlsx(sheets);
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": XLSX_TYPE,
      "Content-Length": String(file.length),
      // Only digits, letters and - _ : both parts are made from checked day keys and a fixed list.
      "Content-Disposition": `attachment; filename="report-${q.r}-${name}.xlsx"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
