import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, OctagonAlert, Plus } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, Chips, EmptyState, PageHeader, buttonClass, cn } from "@/components/ui";
import { HourGrid, type GridDay } from "@/components/hour-grid";
import { DayTimeline, IssueList } from "@/components/day-timeline";
import { QuerySelect } from "@/components/pickers";
import { canManage, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { effectiveEnd } from "@/lib/conflicts";
import { addDaysKey, formatDay, formatLongDay, formatMonth, formatTime, istDateKey, istDayRange, istMonthRange, parseDateKey, todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { getDayPlan } from "@/server/day-plan";

export const metadata: Metadata = { title: "Calendar" };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const VIEWS = ["month", "week", "day"] as const;
type View = (typeof VIEWS)[number];

/** Monday of the week that contains dateKey. */
function weekStart(dateKey: string) {
  const dow = new Date(`${dateKey}T00:00:00Z`).getUTCDay();
  return addDaysKey(dateKey, -((dow + 6) % 7));
}

function NavButtons({ prev, next, todayHref, todayLabel, prevLabel, nextLabel }: { prev: string; next: string; todayHref: string; todayLabel: string; prevLabel: string; nextLabel: string }) {
  return (
    <div className="flex gap-1">
      <Link href={prev} className={buttonClass("ghost", "sm")} aria-label={prevLabel}>
        <ChevronLeft className="size-5" aria-hidden="true" />
      </Link>
      <Link href={todayHref} className={buttonClass("ghost", "sm")}>
        {todayLabel}
      </Link>
      <Link href={next} className={buttonClass("ghost", "sm")} aria-label={nextLabel}>
        <ChevronRight className="size-5" aria-hidden="true" />
      </Link>
    </div>
  );
}

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const user = await requireUser();
  const manage = canManage(user);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title="No executive profile available" />;

  const today = todayKey();
  const date = typeof sp.date === "string" && parseDateKey(sp.date) ? sp.date : today;
  const view: View = VIEWS.includes(sp.view as View) ? (sp.view as View) : "month";
  const monthKey = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : date.slice(0, 7);
  const month = istMonthRange(monthKey);

  const week = view === "week" ? Array.from({ length: 7 }, (_, i) => addDaysKey(weekStart(date), i)) : [];
  const [monthProgrammes, plan, weekPlans] = await Promise.all([
    view !== "month" ? Promise.resolve([]) : prisma.programme.findMany({
      where: { executiveId: executive.id, officialStart: { gte: month.start, lt: month.end }, status: { notIn: ["CANCELLED", "POSTPONED"] } },
      select: { officialStart: true },
    }),
    getDayPlan(executive, date),
    Promise.all(week.map((k) => getDayPlan(executive, k))),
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
  const link = (params: string, v: View = view) => `/calendar?view=${v}&${params}${execQs}`;
  const gridDay = (key: string, p: typeof plan): GridDay => ({ key, label: formatDay(istDayRange(key).start), analysis: p.analysis, journeys: p.planJourneys, isToday: key === today });

  return (
    <>
      <PageHeader
        title="Calendar"
        description="Month, week and day views. Times in IST."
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
      <Chips
        items={VIEWS.map((v) => ({ href: link(`date=${date}`, v), label: v === "month" ? "Month" : v === "week" ? "Week" : "Day", active: v === view }))}
      />
      {view === "month" && (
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
            <CardHeader
              title={formatLongDay(istDayRange(date).start)}
              description={`${plan.analysis.programmes.length} programme${plan.analysis.programmes.length === 1 ? "" : "s"}`}
              action={
                <Link href={link(`date=${date}`, "day")} className="text-sm font-semibold text-brand-700 hover:underline">
                  Day view →
                </Link>
              }
            />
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
      )}

      {view === "week" && (
        <Card>
          <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
            <h2 className="text-lg font-semibold">
              {formatDay(istDayRange(week[0]).start)} – {formatDay(istDayRange(week[6]).start)}
            </h2>
            <NavButtons
              prev={link(`date=${addDaysKey(week[0], -7)}`)}
              next={link(`date=${addDaysKey(week[0], 7)}`)}
              todayHref={link(`date=${today}`)}
              todayLabel="This week"
              prevLabel="Previous week"
              nextLabel="Next week"
            />
          </div>
          <CardBody>
            {/* Tablet and desktop: 7-day hour grid */}
            <div className="hidden md:block">
              <div className="ml-11 grid grid-cols-7 gap-px pb-2">
                {week.map((k, i) => {
                  const critical = weekPlans[i].analysis.criticalCount;
                  return (
                    <Link
                      key={k}
                      href={link(`date=${k}`, "day")}
                      aria-current={k === today ? "date" : undefined}
                      className={cn("flex flex-col items-center rounded-lg py-1.5 text-sm hover:bg-canvas", k === today && "bg-brand-50 text-brand-700")}
                    >
                      <span className="font-semibold">{formatDay(istDayRange(k).start).split(",")[0]}</span>
                      <span className="text-xs text-muted">{formatDay(istDayRange(k).start).split(", ")[1]}</span>
                      {critical > 0 && (
                        <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-brand-700">
                          <OctagonAlert className="size-3" aria-hidden="true" /> {critical}
                          <span className="sr-only">{critical === 1 ? "conflict" : "conflicts"}</span>
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
              <HourGrid days={week.map((k, i) => gridDay(k, weekPlans[i]))} hourPx={44} compact />
            </div>
            {/* Phone: one list per day */}
            <ol className="divide-y divide-line md:hidden">
              {week.map((k, i) => {
                const a = weekPlans[i].analysis;
                const flagged = new Set(a.issues.filter((x) => x.severity === "critical").flatMap((x) => x.programmeIds));
                return (
                  <li key={k} className="py-3">
                    <Link href={link(`date=${k}`, "day")} className="flex items-center justify-between gap-2 font-semibold hover:underline">
                      <span className={cn(k === today && "text-brand-700")}>{formatDay(istDayRange(k).start)}{k === today ? " · Today" : ""}</span>
                      {a.criticalCount > 0 && <Badge tone="danger">{a.criticalCount === 1 ? "1 conflict" : `${a.criticalCount} conflicts`}</Badge>}
                    </Link>
                    {a.programmes.length === 0 ? (
                      <p className="mt-1 text-sm text-muted">No programmes</p>
                    ) : (
                      <ul className="mt-1.5 space-y-1">
                        {a.programmes.map((p) => (
                          <li key={p.id}>
                            <Link href={`/programmes/${p.id}`} className="flex items-start gap-2 text-sm hover:underline">
                              <span className="w-24 shrink-0 tabular-nums text-muted">
                                {formatTime(p.start)}–{formatTime(effectiveEnd(p))}
                              </span>
                              <span className="min-w-0 flex-1">{p.title}</span>
                              {flagged.has(p.id) && <OctagonAlert className="size-4 shrink-0 text-brand-600" aria-label="Conflict" />}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
          </CardBody>
        </Card>
      )}

      {view === "day" && (
        <div className="grid gap-5 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
              <h2 className="text-lg font-semibold">{formatLongDay(istDayRange(date).start)}</h2>
              <NavButtons
                prev={link(`date=${addDaysKey(date, -1)}`)}
                next={link(`date=${addDaysKey(date, 1)}`)}
                todayHref={link(`date=${today}`)}
                todayLabel="Today"
                prevLabel="Previous day"
                nextLabel="Next day"
              />
            </div>
            <CardBody>
              <HourGrid days={[gridDay(date, plan)]} />
              <p className="mt-3 text-xs text-muted">Shaded: travel. Red outline: conflict. Amber outline: warning.</p>
            </CardBody>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader title="Plan and checks" description={`${plan.analysis.programmes.length} programme${plan.analysis.programmes.length === 1 ? "" : "s"}`} />
            <CardBody className="space-y-4">
              {plan.programmes.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">Nothing scheduled.</p>
              ) : (
                <>
                  <IssueList issues={plan.analysis.issues} />
                  <DayTimeline plan={plan} canManage={manage} />
                </>
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </>
  );
}
