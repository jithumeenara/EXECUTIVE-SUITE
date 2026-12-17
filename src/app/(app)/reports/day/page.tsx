import type { Metadata } from "next";
import { ChangeList } from "@/components/change-list";
import { CalendarDays, ClipboardCheck, History } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, PageHeader, cn } from "@/components/ui";
import { IssueSheet } from "@/components/day-timeline";
import { DateJump, QuerySelect } from "@/components/pickers";
import { PrintButton } from "@/components/print-button";
import { MANAGERS, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { summariseDay, type Outcome } from "@/lib/day-summary";
import { PICKUP_STATUS, PROGRAMME_STATUS, TRAVEL_MODE } from "@/lib/labels";
import { formatDuration, formatLongDay, formatTime, istDayRange, parseDateKey, todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { getDayPlan } from "@/server/day-plan";
import { segmentPhone } from "@/lib/field-crypto";
import { RestrictedMark } from "@/components/restricted-mark";
import { changeLog } from "@/server/change-log";
import { contactsFor } from "@/server/programme-contacts";
import { contactLabel } from "@/lib/programme-contacts";

export const metadata: Metadata = { title: "Day report" };

const OUTCOME: Record<Outcome, { label: string; tone: "success" | "danger" | "neutral" | "warning" | "info" }> = {
  completed: { label: "Completed", tone: "success" },
  missed: { label: "Not marked", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  postponed: { label: "Postponed", tone: "neutral" },
  in_progress: { label: "Still ongoing", tone: "warning" },
  upcoming: { label: "Later today", tone: "info" },
};

export default async function DayReportPage({ searchParams }: PageProps<"/reports/day">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title="Add the executive's profile first" action={<ButtonLink href="/settings/executives/new">Add executive</ButtonLink>} />;
  const date = typeof sp.date === "string" && parseDateKey(sp.date) ? sp.date : todayKey();

  const plan = await getDayPlan(executive, date);
  const events = await prisma.programmeStatusEvent.findMany({
    where: { programmeId: { in: plan.programmes.map((p) => p.id) } },
    select: { programmeId: true, toStatus: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  const contacts = await contactsFor(plan.programmes.map((p) => p.id));
  const changes = await changeLog({ programmeIds: plan.programmes.map((p) => p.id), journeyIds: plan.journeys.map((j) => j.id) });
  const now = new Date();
  const summary = summariseDay(
    plan.programmes.map((p) => ({
      id: p.id,
      title: p.title,
      officialStart: p.officialStart,
      officialEnd: p.officialEnd,
      expectedEnd: p.expectedEnd,
      status: p.status,
      events: events.filter((e) => e.programmeId === p.id),
    })),
    now,
  );

  // One time-ordered list: programmes and the travel legs between them.
  const items = [
    ...plan.programmes.map((p) => ({ kind: "programme" as const, at: p.officialStart, p })),
    ...plan.journeys.flatMap((j) => j.segments.map((s) => ({ kind: "leg" as const, at: s.departAt, s }))),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  return (
    <>
      <PageHeader
        title="Day report"
        description={`${executive.name} · ${formatLongDay(istDayRange(date).start)}`}
        back={{ href: "/reports", label: "Reports" }}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {executives.length > 1 && <QuerySelect param="exec" value={executive.id} label="Executive" options={executives.map((e) => ({ value: e.id, label: e.name }))} />}
            <DateJump value={date} />
            <PrintButton />
          </div>
        }
      />

      <RestrictedMark name={user.name} at={now} />
      <div className="space-y-5">
        <Card>
          <CardHeader title="Daily schedule" icon={<CalendarDays />} description="Official times. Print or save as PDF to share." />
          <CardBody className="space-y-4">
            {items.length === 0 ? (
              <p className="text-sm text-muted">Nothing scheduled.</p>
            ) : (
              <>
                <IssueSheet issues={plan.analysis.issues} />
                <ol className="divide-y divide-line">
                  {items.map((it) =>
                    it.kind === "programme" ? (
                      <li key={it.p.id} className="grid gap-1 py-3 sm:grid-cols-[7rem_1fr] sm:gap-4 print:break-inside-avoid">
                        <p className="font-semibold tabular-nums">
                          {formatTime(it.p.officialStart)}–{formatTime(it.p.officialEnd)}
                        </p>
                        <div className="min-w-0 text-sm">
                          <p className="flex flex-wrap items-center gap-2 text-base font-semibold">
                            {it.p.title}
                            <Badge tone={PROGRAMME_STATUS[it.p.status].tone}>{PROGRAMME_STATUS[it.p.status].label}</Badge>
                          </p>
                          {it.p.venue && (
                            <p>
                              {it.p.venue.name}
                              {it.p.venue.address ? `, ${it.p.venue.address}` : ""}
                            </p>
                          )}
                          {(contacts.get(it.p.id) ?? []).map((c) => (
                            <p key={c.id} className="text-muted">
                              Contact: {contactLabel(c)}
                              {c.phone ? `, ${c.phone}` : ""}
                            </p>
                          ))}
                          {it.p.expectedEnd && it.p.expectedEnd > it.p.officialEnd && <p className="text-warning-600">Expected to end {formatTime(it.p.expectedEnd)}</p>}
                        </div>
                      </li>
                    ) : (
                      <li key={it.s.id} className="grid gap-1 py-2.5 text-sm text-ink-soft sm:grid-cols-[7rem_1fr] sm:gap-4 print:break-inside-avoid">
                        <p className="tabular-nums">
                          {formatTime(it.s.departAt)}–{formatTime(it.s.arriveAt)}
                        </p>
                        <div className="min-w-0 border-l-2 border-line-strong pl-3">
                          <p>
                            <span className="font-semibold">{TRAVEL_MODE[it.s.mode]}</span>: {it.s.fromPlace} → {it.s.toPlace}
                            {it.s.reference ? ` · ${it.s.reference}` : ""}
                          </p>
                          {(it.s.driverName || it.s.vehicleNumber || it.s.pickupPoint) && (
                            <p className="text-muted">
                              {[it.s.driverName && `Driver ${it.s.driverName}${segmentPhone(it.s) ? ` (${segmentPhone(it.s)})` : ""}`, it.s.vehicleNumber, it.s.pickupPoint && `pickup: ${it.s.pickupPoint}`]
                                .filter(Boolean)
                                .join(" · ")}
                              {it.s.pickupStatus !== "NOT_NEEDED" && ` · ${PICKUP_STATUS[it.s.pickupStatus].label}`}
                            </p>
                          )}
                        </div>
                      </li>
                    ),
                  )}
                </ol>
              </>
            )}
          </CardBody>
        </Card>

        <Card className="print:break-before-page">
          <CardHeader title="End-of-day summary" icon={<ClipboardCheck />} description="From the status updates recorded during the day." />
          <CardBody className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                ["Completed", summary.totals.completed],
                ["Not marked", summary.totals.missed],
                ["Cancelled / postponed", summary.totals.cancelledOrPostponed],
                ["Ran over", summary.totals.extended ? `${summary.totals.extended} (+${formatDuration(summary.totals.extendedMinutes)})` : 0],
                ["Started 10+ min late", summary.totals.lateStarts],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-lg border border-line p-3">
                  <dt className="text-xs font-medium text-muted">{label}</dt>
                  <dd className="mt-1 text-lg font-bold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            {summary.rows.length > 0 && (
              <ul className="divide-y divide-line">
                {summary.rows.map((r) => (
                  <li key={r.id} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[1fr_10rem_10rem_8rem] sm:items-center sm:gap-3 print:break-inside-avoid">
                    <span className="font-semibold">{r.title}</span>
                    <span className="tabular-nums text-muted">
                      Planned {formatTime(r.officialStart)}–{formatTime(r.officialEnd)}
                    </span>
                    <span className={cn("tabular-nums", r.lateStartMinutes >= 10 && "font-semibold text-brand-700")}>
                      {r.actualStart ? `Actual ${formatTime(r.actualStart)}–${r.actualEnd ? formatTime(r.actualEnd) : "…"}` : r.actualEnd ? `Over by ${formatTime(r.actualEnd)}` : "No actual times"}
                    </span>
                    <span>
                      <Badge tone={OUTCOME[r.outcome].tone}>{OUTCOME[r.outcome].label}</Badge>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted">“Not marked”: its time has passed but nobody recorded that it took place. Use the dashboard to confirm it.</p>
          </CardBody>
        </Card>

        <Card className="print:break-inside-avoid">
          <CardHeader title="Changes to this day" icon={<History />} description="Every change to these programmes and their travel, newest first. Compare with the time on a printed copy to see what changed since." />
          <CardBody>
            <ChangeList entries={changes} />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
