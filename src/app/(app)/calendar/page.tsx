import type { Metadata } from "next";
import Link from "next/link";
import { ProgrammeLink } from "@/components/programme-link";
import { ChevronLeft, ChevronRight, OctagonAlert } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, cn } from "@/components/ui";
import { HourGrid, type GridDay } from "@/components/hour-grid";
import { DaySheet } from "@/components/day-sheet";
import { QuerySelect } from "@/components/pickers";
import { EVERYONE, canManage, requireUser } from "@/lib/authz";
import { isStaffUser } from "@/server/staff-view";
import { StaffDays } from "../_staff/days";
import { prisma } from "@/lib/db";
import { effectiveEnd } from "@/lib/conflicts";
import { addDaysKey, formatTime, istDateKey, istDayRange, istMonthRange, parseDateKey, todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { getDayPlan } from "@/server/day-plan";
import { venueOptions } from "@/server/options";
import { mapsReady } from "@/server/google-maps";
import { quickStart } from "@/lib/quick-add";
import { QuickAdd } from "../programmes/quick-add";
import { getTravelDefaults } from "@/server/system-settings";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { longDay, monthName, shortDay, weekdayNames, weekdayShort } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { BUSY_STATUSES, fullWhere, pageViewer, seesAllPrivate, shownWhere } from "@/server/programme-privacy";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).calendar.title };
}

const VIEWS = ["month", "week", "day"] as const;
type View = (typeof VIEWS)[number];

/** Monday of the week that contains dateKey. */
function weekStart(dateKey: string) {
  const dow = new Date(`${dateKey}T00:00:00Z`).getUTCDay();
  return addDaysKey(dateKey, -((dow + 6) % 7));
}

const count = (n: number, t: Dictionary["calendar"]) => (n === 1 ? t.oneProgramme : n === 0 ? t.noProgrammes : fmt(t.programmes, { count: n }));

/** ‹ Today › in one rounded group. */
function NavButtons({ prev, next, todayHref, todayLabel, prevLabel, nextLabel }: { prev: string; next: string; todayHref: string; todayLabel: string; prevLabel: string; nextLabel: string }) {
  const btn = "grid h-9 min-w-9 place-items-center rounded-full px-2 text-sm font-semibold text-ink-soft transition-colors hover:bg-canvas hover:text-ink";
  return (
    <div className="flex shrink-0 items-center rounded-full border border-line bg-surface p-0.5">
      <Link href={prev} className={btn} aria-label={prevLabel}>
        <ChevronLeft className="size-5" aria-hidden="true" />
      </Link>
      <Link href={todayHref} className={cn(btn, "px-3")}>
        {todayLabel}
      </Link>
      <Link href={next} className={btn} aria-label={nextLabel}>
        <ChevronRight className="size-5" aria-hidden="true" />
      </Link>
    </div>
  );
}

const DAY_STEP = "grid size-[44px] place-items-center rounded-full border border-line text-ink-soft transition-colors hover:bg-canvas hover:text-ink";

/** Month / Week / Day as one segmented switch. */
function ViewSwitch({ items }: { items: { href: string; label: string; active: boolean }[] }) {
  return (
    <nav aria-label="View" className="mb-5 inline-flex rounded-full border border-line bg-surface p-1 shadow-card">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.active ? "page" : undefined}
          className={cn(
            "h-9 rounded-full px-4 text-sm font-semibold leading-9 transition-colors sm:px-5",
            i.active ? "bg-fill text-white shadow-sm" : "text-ink-soft hover:bg-canvas hover:text-ink",
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const [user, locale] = await Promise.all([requireUser(EVERYONE), getLocale()]);
  if (isStaffUser(user)) return <StaffDays user={user} what="schedule" date={(await searchParams).date} />;
  const t = await getDictionary();
  const c = t.calendar;
  const manage = canManage(user);
  const viewer = await pageViewer(user);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title={c.noExecutive} />;

  const today = todayKey();
  const date = typeof sp.date === "string" && parseDateKey(sp.date) ? sp.date : today;
  const view: View = VIEWS.includes(sp.view as View) ? (sp.view as View) : "month";
  const monthKey = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : date.slice(0, 7);
  const month = istMonthRange(monthKey);

  const week = view === "week" ? Array.from({ length: 7 }, (_, i) => addDaysKey(weekStart(date), i)) : [];
  // The popup starts on the chosen day; on a past day it offers today.
  const addDay = date < today ? today : date;
  const [monthProgrammes, plan, weekPlans, venues] = await Promise.all([
    view !== "month"
      ? Promise.resolve([])
      : prisma.programme.findMany({
          where: { executiveId: executive.id, officialStart: { gte: month.start, lt: month.end }, status: { notIn: ["CANCELLED", "POSTPONED"] }, AND: [shownWhere(viewer), ...(seesAllPrivate(viewer) ? [] : [{ OR: [fullWhere(viewer), { status: { in: [...BUSY_STATUSES] } }] }])] },
          select: { officialStart: true },
        }),
    getDayPlan(executive, date, viewer),
    Promise.all(week.map((k) => getDayPlan(executive, k, viewer))),
    manage ? venueOptions() : Promise.resolve([]),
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
  const gridDay = (key: string, p: typeof plan): GridDay => ({ key, label: shortDay(istDayRange(key).start, locale), analysis: p.analysis, journeys: p.planJourneys, isToday: key === today });
  const monthTitle = monthName(month.year, month.month, locale);

  return (
    <>
      <PageHeader
        title={c.title}
        description={c.description}
        addDialog={manage && <QuickAdd google={await mapsReady()} executive={{ id: executive.id, name: executive.name }} showName={executives.length > 1} venues={venues} date={addDay} start={quickStart(addDay === today, formatTime(new Date()))} today={today} label={c.add} minutes={(await getTravelDefaults()).programmeMinutes} />}
        actions={executives.length > 1 && <QuerySelect param="exec" value={executive.id} label={c.executive} options={executives.map((e) => ({ value: e.id, label: e.name }))} />}
      />
      <ViewSwitch items={VIEWS.map((v) => ({ href: link(`date=${date}`, v), label: c[v], active: v === view }))} />

      {view === "month" && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-5 [&>*]:min-w-0">
          <div className="space-y-5 lg:col-span-3">
            <Card>
              <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-5 sm:pt-5">
                <h2 className="text-xl font-bold tracking-tight">{monthTitle}</h2>
                <NavButtons
                  prev={link(`month=${shift(-1)}&date=${date}`)}
                  next={link(`month=${shift(1)}&date=${date}`)}
                  todayHref={link(`date=${today}`)}
                  todayLabel={c.today}
                  prevLabel={c.prevMonth}
                  nextLabel={c.nextMonth}
                />
              </div>
              <CardBody>
                <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-semibold uppercase tracking-wide text-muted" aria-hidden="true">
                  {weekdayNames(locale).map((d, i) => (
                    <div key={d} className={cn("truncate py-2", i >= 5 && "text-brand-700")}>
                      {d}
                    </div>
                  ))}
                </div>
                <nav className="grid grid-cols-7 gap-1 sm:gap-1.5" aria-label={fmt(c.daysIn, { month: monthTitle })}>
                  {cells.map((key, i) => {
                    if (!key) return <div key={`e${i}`} />;
                    const n = counts.get(key) ?? 0;
                    const selected = key === date;
                    const isToday = key === today;
                    const weekend = i % 7 >= 5;
                    return (
                      <Link
                        key={key}
                        href={link(`month=${monthKey}&date=${key}`)}
                        aria-current={selected ? "date" : undefined}
                        aria-label={`${longDay(istDayRange(key).start, locale)}, ${count(n, c)}`}
                        className={cn(
                          "relative flex aspect-square flex-col items-center justify-center rounded-xl text-sm font-semibold tabular-nums transition-all sm:aspect-[5/4]",
                          selected
                            ? "bg-fill text-white shadow-md shadow-fill/25"
                            : isToday
                              ? "bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200"
                              : cn("hover:bg-canvas", weekend ? "text-muted" : "text-ink", n > 0 && "bg-canvas/60"),
                        )}
                      >
                        {Number(key.slice(8))}
                        <span className="mt-1 flex h-1.5 gap-0.5" aria-hidden="true">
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
          </div>

          <div className="lg:col-span-2">
            <DaySheet
              plan={plan}
              date={date}
              executiveId={executive.id}
              canManage={manage}
              nav={
                <Link href={link(`date=${date}`, "day")} className="shrink-0 text-sm font-semibold text-brand-700 hover:underline">
                  {c.dayView} →
                </Link>
              }
            />
          </div>
        </div>
      )}

      {view === "week" && (
        <Card>
          <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
            <h2 className="text-lg font-bold tracking-tight">
              {shortDay(istDayRange(week[0]).start, locale)} – {shortDay(istDayRange(week[6]).start, locale)}
            </h2>
            <NavButtons
              prev={link(`date=${addDaysKey(week[0], -7)}`)}
              next={link(`date=${addDaysKey(week[0], 7)}`)}
              todayHref={link(`date=${today}`)}
              todayLabel={c.thisWeek}
              prevLabel={c.prevWeek}
              nextLabel={c.nextWeek}
            />
          </div>
          <CardBody>
            {/* Tablet and desktop: 7-day hour grid */}
            <div className="hidden md:block">
              <div className="ml-11 grid grid-cols-7 gap-px pb-2">
                {week.map((k, i) => {
                  const critical = weekPlans[i].analysis.criticalCount;
                  const [wd, rest] = [weekdayShort(istDayRange(k).start, locale), Number(k.slice(8))];
                  return (
                    <Link
                      key={k}
                      href={link(`date=${k}`, "day")}
                      aria-current={k === today ? "date" : undefined}
                      className={cn("flex flex-col items-center rounded-xl py-1.5 text-sm hover:bg-canvas", k === today && "bg-brand-50 text-brand-700")}
                    >
                      <span className="text-xs font-semibold uppercase text-muted">{wd}</span>
                      <span className="text-lg font-bold tabular-nums">{rest}</span>
                      {critical > 0 && (
                        <span className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-brand-700">
                          <OctagonAlert className="size-3" aria-hidden="true" /> {critical}
                          <span className="sr-only">{critical === 1 ? c.oneConflict : fmt(c.conflicts, { count: critical })}</span>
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
                      <span className={cn(k === today && "text-brand-700")}>
                        {shortDay(istDayRange(k).start, locale)}
                        {k === today ? ` · ${c.today}` : ""}
                      </span>
                      {a.criticalCount > 0 && <Badge tone="danger">{a.criticalCount === 1 ? c.oneConflict : fmt(c.conflicts, { count: a.criticalCount })}</Badge>}
                    </Link>
                    {a.programmes.length === 0 ? (
                      <p className="mt-1 text-sm text-muted">{c.noProgrammes}</p>
                    ) : (
                      <ul className="mt-1">
                        {a.programmes.map((p) => (
                          <li key={p.id}>
                            <ProgrammeLink id={p.id} className="flex min-h-11 items-center gap-2 py-1 text-sm hover:underline">
                              <span className="w-24 shrink-0 tabular-nums text-muted">
                                {formatTime(p.start)}–{formatTime(effectiveEnd(p))}
                              </span>
                              <span className="min-w-0 flex-1">{p.title}</span>
                              {flagged.has(p.id) && <OctagonAlert className="size-4 shrink-0 text-brand-600" aria-label={c.oneConflict} />}
                            </ProgrammeLink>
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
        // The list is the day; the hour grid is a second look at it, where there is room beside it.
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-5 [&>*]:min-w-0">
          <div className="lg:col-span-3">
            <DaySheet
              plan={plan}
              date={date}
              executiveId={executive.id}
              canManage={manage}
              today={
                date !== today && (
                  <Link href={link(`date=${today}`)} className="inline-flex min-h-6 items-center font-semibold text-brand-700 hover:underline">
                    {c.today}
                  </Link>
                )
              }
              nav={
                <div className="flex shrink-0 gap-1">
                  <Link href={link(`date=${addDaysKey(date, -1)}`)} className={DAY_STEP} aria-label={c.prevDay}>
                    <ChevronLeft className="size-5" aria-hidden="true" />
                  </Link>
                  <Link href={link(`date=${addDaysKey(date, 1)}`)} className={DAY_STEP} aria-label={c.nextDay}>
                    <ChevronRight className="size-5" aria-hidden="true" />
                  </Link>
                </div>
              }
            />
          </div>
          <Card className="hidden lg:col-span-2 lg:block">
            <CardHeader title={c.hours} />
            <CardBody className="pt-3">
              <HourGrid days={[gridDay(date, plan)]} hourPx={40} />
              <p className="mt-3 text-xs text-muted">{c.legend}</p>
            </CardBody>
          </Card>
        </div>
      )}
    </>
  );
}
