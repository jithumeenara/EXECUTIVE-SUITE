import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { ButtonLink, Card, CardBody, CardHeader, EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { QuerySelect } from "@/components/pickers";
import { MANAGERS, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { journeyTravelMinutes } from "@/lib/conflicts";
import { PROGRAMME_STATUS, PROGRAMME_STATUSES, formatPaise } from "@/lib/labels";
import { formatDuration, formatMonth, istMonthRange, todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";

export const metadata: Metadata = { title: "Reports" };

function monthKeyShift(year: number, month: number, n: number) {
  const d = new Date(Date.UTC(year, month + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title="Add the executive's profile first" action={<ButtonLink href="/settings/executives/new">Add executive</ButtonLink>} />;

  const monthKey = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : todayKey().slice(0, 7);
  const month = istMonthRange(monthKey);
  const execQs = executives.length > 1 ? `&exec=${executive.id}` : "";

  // Six-month trend ending with the selected month.
  const trendKeys = Array.from({ length: 6 }, (_, i) => monthKeyShift(month.year, month.month, i - 5));
  const trendStart = istMonthRange(trendKeys[0]).start;

  const [programmes, trendRows, journeys, expenses] = await Promise.all([
    prisma.programme.groupBy({ by: ["status"], where: { executiveId: executive.id, officialStart: { gte: month.start, lt: month.end } }, _count: true }),
    prisma.programme.findMany({ where: { executiveId: executive.id, officialStart: { gte: trendStart, lt: month.end }, status: { notIn: ["CANCELLED"] } }, select: { officialStart: true } }),
    prisma.journey.findMany({
      where: { executiveId: executive.id, plannedDeparture: { gte: month.start, lt: month.end }, status: { not: "CANCELLED" } },
      include: { segments: { select: { departAt: true, arriveAt: true, distanceKm: true } } },
    }),
    prisma.expense.aggregate({
      where: { executiveId: executive.id, spentOn: { gte: new Date(Date.UTC(month.year, month.month, 1)), lt: new Date(Date.UTC(month.year, month.month + 1, 1)) } },
      _sum: { amountPaise: true },
    }),
  ]);

  const total = programmes.reduce((s, r) => s + r._count, 0);
  const count = (s: string) => programmes.find((r) => r.status === s)?._count ?? 0;
  const trend = trendKeys.map((k) => ({
    key: k,
    n: trendRows.filter((p) => {
      const r = istMonthRange(k);
      return p.officialStart >= r.start && p.officialStart < r.end;
    }).length,
  }));
  const maxTrend = Math.max(1, ...trend.map((t) => t.n));
  const travelMinutes = journeys.reduce((s, j) => s + journeyTravelMinutes(j), 0);
  const km = journeys.flatMap((j) => j.segments).reduce((s, x) => s + (x.distanceKm ?? 0), 0);

  return (
    <>
      <PageHeader
        title="Reports"
        description="Monthly summary of programmes, travel and spending."
        actions={
          <>
            <ButtonLink href={`/reports/day?exec=${executive.id}`} variant="secondary">
              <CalendarDays className="size-4" aria-hidden="true" /> Day report
            </ButtonLink>
            <a href={`/api/reports/programmes?month=${monthKey}&exec=${executive.id}`} className={buttonClass("secondary")}>
              <Download className="size-4" aria-hidden="true" /> Programmes CSV
            </a>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={`/reports?month=${monthKeyShift(month.year, month.month, -1)}${execQs}`} className={buttonClass("secondary", "sm")} aria-label="Previous month">
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Link>
        <span className="min-w-36 text-center font-semibold">{formatMonth(month.year, month.month)}</span>
        <Link href={`/reports?month=${monthKeyShift(month.year, month.month, 1)}${execQs}`} className={buttonClass("secondary", "sm")} aria-label="Next month">
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
        {executives.length > 1 && <QuerySelect param="exec" value={executive.id} label="Executive" options={executives.map((e) => ({ value: e.id, label: e.name }))} />}
      </div>

      <section aria-label="Key figures" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Programmes", value: String(total) },
          { label: "Completed", value: String(count("COMPLETED")) },
          { label: "Travel time", value: formatDuration(travelMinutes) + (km ? ` · ${Math.round(km)} km` : "") },
          { label: "Expenses", value: formatPaise(expenses._sum.amountPaise ?? 0) },
        ].map((s) => (
          <Card key={s.label}>
            <div className="p-4 sm:p-5">
              <div className="text-sm text-muted">{s.label}</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-brand-700 sm:text-2xl">{s.value}</div>
            </div>
          </Card>
        ))}
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Programmes per month" description="Last six months (cancelled excluded)" />
          <CardBody>
            <div className="flex h-56 items-end gap-3 sm:gap-6" role="img" aria-label={trend.map((t) => `${formatMonth(+t.key.slice(0, 4), +t.key.slice(5) - 1)}: ${t.n}`).join(", ")}>
              {trend.map((t) => (
                <div key={t.key} className="flex flex-1 flex-col items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums">{t.n}</span>
                  <div className={`w-full max-w-14 rounded-t-md ${t.key === monthKey ? "bg-brand-600" : "bg-brand-200"}`} style={{ height: `${Math.max(4, (t.n / maxTrend) * 170)}px` }} />
                  <span className="text-xs text-muted">{formatMonth(+t.key.slice(0, 4), +t.key.slice(5) - 1).slice(0, 3)}</span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Programme status" description={formatMonth(month.year, month.month)} />
          <CardBody>
            {total === 0 ? (
              <p className="text-sm text-muted">No programmes this month.</p>
            ) : (
              <ul className="divide-y divide-line">
                {PROGRAMME_STATUSES.filter((s) => count(s) > 0).map((s) => (
                  <li key={s} className="flex justify-between py-2.5 text-sm">
                    <span className="font-medium">{PROGRAMME_STATUS[s].label}</span>
                    <span className="font-bold tabular-nums text-brand-700">{count(s)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
