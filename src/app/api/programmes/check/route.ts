import { NextResponse, connection, type NextRequest } from "next/server";
import { z } from "zod";
import { AuthorizationError, MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { istDateTime, optionalUuid, uuid } from "@/lib/forms";
import { formatDuration, formatTime } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { durationText, issueText } from "@/lib/issue-text";
import { shownIssues, slotTone } from "@/lib/quick-add";
import { NEW_PROGRAMME_ID, checkProgrammeSlot } from "@/server/day-plan";
import { pageViewer, seesProgramme } from "@/server/programme-privacy";

const NO_STORE = { "Cache-Control": "no-store, private" };

const Query = z
  .object({
    executiveId: uuid,
    id: optionalUuid,
    venueId: optionalUuid,
    title: z.string().trim().max(200).optional().default(""),
    start: istDateTime("Start"),
    end: istDateTime("End"),
  })
  .refine((v) => v.end > v.start && v.end.getTime() - v.start.getTime() <= 24 * 3600_000);

// Live check for the programme form: the day's other programmes and the clashes this time would cause.
// Read-only; the same check runs again when the form is saved.
export async function GET(request: NextRequest) {
  await connection(); // request time only, never prerendered at build
  try {
    const user = await authorize(MANAGERS);
    const parsed = Query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!parsed.success) return NextResponse.json({ error: "Incomplete" }, { status: 400, headers: NO_STORE });
    const q = parsed.data;
    await assertExecutiveVisible(user, q.executiveId);
    if (q.id) {
      const existing = await prisma.programme.findUnique({ where: { id: q.id }, select: { executiveId: true } });
      if (!existing || !(await seesProgramme(user, q.id))) return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
      await assertExecutiveVisible(user, existing.executiveId);
    }
    const executive = await prisma.executive.findUnique({ where: { id: q.executiveId }, select: { id: true, defaultBufferMinutes: true } });
    if (!executive) return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
    const [locale, words] = [await getLocale(), await getDictionary()];
    const t = words.quickAdd;
    const candidate = q.id ?? NEW_PROGRAMME_ID;
    const r = await checkProgrammeSlot(executive, { id: q.id, title: q.title || t.thisOne, start: q.start, end: q.end, venueId: q.venueId }, await pageViewer(user));
    return NextResponse.json(
      {
        dateKey: r.dateKey,
        // For the "Add programme" popup, in the person's language: one colour, why, and when to leave.
        tone: slotTone(r.issues, r.gaps),
        texts: shownIssues(r.issues).map((i) => issueText(i, locale)),
        leave: r.gaps.flatMap((g) => {
          if (!g.leaveBy || !g.travelMinutes) return [];
          const incoming = g.toId === candidate;
          const other = r.others.find((o) => o.id === (incoming ? g.fromId : g.toId));
          return [fmt(incoming ? t.leaveIn : t.leaveOut, { title: other?.title ?? "", time: formatTime(g.leaveBy) })];
        }),
        others: r.others.map((o) => ({ title: o.title, time: `${formatTime(o.start)}–${formatTime(o.end)}`, venue: o.venueName, cancelled: o.status === "CANCELLED" || o.status === "POSTPONED" })),
        // For the full form. English keeps the engine's own sentences.
        issues: r.issues.map((i) => {
          if (locale === "en") return { severity: i.severity, message: i.message, suggestion: i.suggestion ?? null };
          const { title, detail } = issueText(i, locale);
          return { severity: i.severity, message: title, suggestion: detail };
        }),
        travel: r.gaps.map((g) => {
          const incoming = g.toId === candidate;
          const other = r.others.find((o) => o.id === (incoming ? g.fromId : g.toId));
          const time = g.travelMinutes ? durationText(g.travelMinutes, locale) : null;
          const inWords = locale === "en" || !time ? null : g.estimate && g.estimate.source !== "own" ? fmt(words.programmeForm.estimated, { time }) : time;
          return {
            direction: incoming ? "in" : "out",
            other: other?.title ?? "",
            minutes: g.travelMinutes,
            text: inWords ?? (g.travelMinutes === null ? null : g.travelMinutes === 0 ? "same venue" : g.estimate?.source === "own" ? `${formatDuration(g.travelMinutes)} (${g.estimate.detail})` : `${g.estimate ? "about " : ""}${formatDuration(g.travelMinutes)}${g.estimate ? ` (estimate: ${g.estimate.detail})` : " (travel plan)"}`),
            leaveBy: g.leaveBy && g.travelMinutes ? formatTime(g.leaveBy) : null,
          };
        }),
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    const status = err instanceof AuthorizationError ? 403 : 500;
    if (status === 500) console.error(err);
    return NextResponse.json({ error: status === 403 ? "Forbidden" : "Error" }, { status, headers: NO_STORE });
  }
}
