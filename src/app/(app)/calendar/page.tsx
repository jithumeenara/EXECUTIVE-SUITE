import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { ButtonLink, Card, CardBody, CardHeader, EmptyState, PageHeader, buttonClass, cn } from "@/components/ui";
import { DayTimeline, IssueList } from "@/components/day-timeline";
import { QuerySelect } from "@/components/pickers";
import { canManage, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { formatLongDay, formatMonth, istDateKey, istDayRange, istMonthRange, parseDateKey, todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { getDayPlan } from "@/server/day-plan";

export const metadata: Metadata = { title: "Calendar" };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const user = await requireUser();
  const manage = canManage(user);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title="No executive profile available" />;

  const today = todayKey();
  const date = typeof sp.date === "string" && parseDateKey(sp.date) ? sp.date : today;
  const monthKey = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : date.slice(0, 7);
  const month = istMonthRange(monthKey);

  const [monthProgrammes, plan] = await Promise.all([
    prisma.programme.findMany({
      where: { executiveId: executive.id, officialStart: { gte: month.start, lt: month.end }, status: { notIn: ["CANCELLED", "POSTPONED"] } },
      select: { officialStart: true },
    }),
    getDayPlan(executive, date),
  ]);
  const counts = new Map<string, number>();
  for (const p of monthProgrammes) {
    const k = istDateKey(p.officialStart);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }

  // Monday-first grid for the month.
  const first = new Date(Date.UTC(month.year, month.month, 1));
  const daysInMonth = new Date(Date.UTC(month.year, month.month + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${monthKey}-${String(i + 1).padStart(2, "0")}`),
  ];
  while (cells.length % 7) cells.push(null);

  const shift = (n: number) => {
    const d = new Date(Date.UTC(month.year, month.month + n, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  };
  const execQs = executives.length > 1 ? `&exec=${executive.id}` : "";
  const link = (params: string) => `/calendar?${params}${execQs}`;

  return (
    <>
      <PageHeader
        title="Calendar"
        description="Month overview and the day's schedule."
        actions={
          <>
            {executives.length > 1 && <QuerySelect param="exec" value={executive.id} label="Executive" options={executives.map((e) => ({ value: e.id, label: e.name }))} />}
            {manage && (
              <ButtonLink href={`/programmes/new?date=${date}&exec=${executive.id}`}>
                <Plus className="size-4" aria-hidden="true" /> Add programme
              </ButtonLink>
            )}
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <div className="flex items-center justify-between px-4 pt-4 sm:px-5 sm:pt-5">
            <h2 className="text-lg font-semibold">{formatMonth(month.year, month.month)}</h2>
            <div className="flex gap-1">
              <Link href={link(`month=${shift(-1)}&date=${date}`)} className={buttonClass("ghost", "sm")} aria-label="Previous month">
                <ChevronLeft className="size-5" aria-hidden="true" />
              </Link>
              <Link href={link(`date=${today}`)} className={buttonClass("ghost", "sm")}>
                Today
              </Link>
              <Link href={link(`month=${shift(1)}&date=${date}`)} className={buttonClass("ghost", "sm")} aria-label="Next month">
                <ChevronRight className="size-5" aria-hidden="true" />
              </Link>
            </div>
          </div>
          <CardBody>
            <div className="grid grid-cols-7 text-center text-xs font-semibold text-muted" aria-hidden="true">
              {WEEKDAYS.map((d) => (
                <div key={d} className="py-2">
                  {d}
                </div>
              ))}
            </div>
            <nav className="grid grid-cols-7 gap-1" aria-label={`Days in ${formatMonth(month.year, month.month)}`}>
              {cells.map((key, i) => {
                if (!key) return <div key={`e${i}`} />;
                const n = counts.get(key) ?? 0;
                const selected = key === date;
                const isToday = key === today;
                return (
                  <Link
                    key={key}
                    href={link(`month=${monthKey}&date=${key}`)}
                    aria-current={selected ? "date" : undefined}
                    aria-label={`${formatLongDay(istDayRange(key).start)}${n ? `, ${n} programme${n > 1 ? "s" : ""}` : ""}`}
                    className={cn(
                      "flex aspect-square flex-col items-center justify-center rounded-lg text-sm font-medium transition-colors sm:aspect-[4/3]",
                      selected ? "bg-brand-600 text-white" : isToday ? "bg-brand-50 text-brand-700" : "hover:bg-canvas",
                    )}
                  >
                    {Number(key.slice(8))}
                    <span className="mt-0.5 flex h-1.5 gap-0.5" aria-hidden="true">
                      {Array.from({ length: Math.min(n, 3) }).map((_, k) => (
                        <span key={k} className={cn("size-1.5 rounded-full", selected ? "bg-white" : "bg-brand-600")} />
                      ))}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title={formatLongDay(istDayRange(date).start)} description={`${plan.analysis.programmes.length} programme${plan.analysis.programmes.length === 1 ? "" : "s"}`} />
          <CardBody className="space-y-4">
            {plan.programmes.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">Nothing scheduled.</p>
            ) : (
              <>
                <IssueList issues={plan.analysis.issues.filter((i) => i.severity === "critical")} />
                <DayTimeline plan={plan} canManage={manage} />
              </>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
