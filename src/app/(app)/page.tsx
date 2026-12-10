import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, CheckSquare, Layers, MapPinned, OctagonAlert, Plus, UserRound } from "lucide-react";
import { Alert, Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, StatCard } from "@/components/ui";
import { DayTimeline, IssueList } from "@/components/day-timeline";
import { QuerySelect } from "@/components/pickers";
import { TaskToggle } from "@/app/(app)/tasks/task-toggle";
import { canManage, requireUser, taskScope } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { effectiveEnd } from "@/lib/conflicts";
import { JOURNEY_STATUS, PROGRAMME_STATUS, PROGRAMME_STATUSES, TASK_PRIORITY } from "@/lib/labels";
import { addMinutes, formatDateTime, formatDay, formatDuration, formatLongDay, formatTime, istHour, istMonthRange, minutesBetween, todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { getDayPlan } from "@/server/day-plan";
import { buildActionQueue } from "@/lib/action-queue";
import { ActionQueue } from "@/components/action-queue";
import { Countdown } from "@/components/countdown";
import { LiveRefresh } from "@/components/live-refresh";

export const metadata: Metadata = { title: "Dashboard" };

function greeting() {
  const h = istHour();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const sp = await searchParams;
  const manage = canManage(user);
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  const firstName = user.name.split(" ")[0];

  if (!executive) {
    return (
      <>
        <Heading name={firstName} />
        {user.role === "pa" ? (
          <EmptyState title="No executive is assigned to you yet" description="An administrator assigns PAs in Settings → Executives. You will see the schedule as soon as you are assigned." />
        ) : manage ? (
          <EmptyState
            title="Add the executive's profile to begin"
            description="Programmes, travel and finance are planned for an executive. Create their profile first."
            action={<ButtonLink href="/settings/executives/new">Add executive</ButtonLink>}
          />
        ) : (
          <EmptyState title="Your login is not linked to an executive profile" description="Ask your administrator or PA to link your account in Settings → Executives." />
        )}
      </>
    );
  }

  const today = todayKey();
  const now = new Date();
  const plan = await getDayPlan(executive, today);
  const taskWhere = { AND: [await taskScope(user)] };
  const month = istMonthRange(today.slice(0, 7));

  const myPas =
    user.role === "executive"
      ? await prisma.executiveAssignment.findMany({ where: { executiveId: executive.id }, include: { user: { select: { name: true, email: true } } }, orderBy: { role: "asc" } })
      : [];
  const [openTasks, openTaskCount, overdueTaskCount, upcomingJourneys, upcomingJourneyCount, monthStatus] = await Promise.all([
    prisma.task.findMany({
      where: { ...taskWhere, status: { not: "DONE" } },
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { priority: "asc" }],
      take: 5,
    }),
    prisma.task.count({ where: { ...taskWhere, status: { not: "DONE" } } }),
    prisma.task.count({ where: { ...taskWhere, status: { not: "DONE" }, dueAt: { lt: now } } }),
    prisma.journey.findMany({
      where: { executiveId: executive.id, status: { notIn: ["CANCELLED", "COMPLETED"] }, plannedDeparture: { gte: now } },
      include: { segments: { orderBy: { position: "asc" }, take: 1 } },
      orderBy: { plannedDeparture: "asc" },
      take: 4,
    }),
    prisma.journey.count({
      where: { executiveId: executive.id, status: { notIn: ["CANCELLED", "COMPLETED"] }, plannedDeparture: { gte: now, lt: addMinutes(now, 7 * 24 * 60) } },
    }),
    prisma.programme.groupBy({
      by: ["status"],
      where: { executiveId: executive.id, officialStart: { gte: month.start, lt: month.end } },
      _count: true,
    }),
  ]);

  const active = plan.analysis.programmes;
  const current = active.find((p) => p.start <= now && effectiveEnd(p) > now && p.status !== "COMPLETED");
  const next = active.find((p) => p.start > now);
  const nextGap = next ? plan.analysis.gaps.find((g) => g.toId === next.id) : undefined;
  const monthTotal = monthStatus.reduce((s, r) => s + r._count, 0);
  const queue = buildActionQueue({
    programmes: active,
    pickups: plan.journeys.flatMap((j) =>
      j.segments
        .filter((s) => s.pickupStatus !== "NOT_NEEDED")
        .map((s) => ({ segmentId: s.id, journeyId: j.id, place: s.pickupPoint ?? s.fromPlace, departAt: s.departAt, status: s.pickupStatus, driverName: s.driverName, driverPhone: s.driverPhone })),
    ),
    criticalConflicts: plan.analysis.criticalCount,
    overdueTasks: overdueTaskCount,
    now,
    canManage: manage,
  });

  return (
    <>
      <Heading
        name={firstName}
        actions={
          <>
            {executives.length > 1 && (
              <QuerySelect param="exec" value={executive.id} label="Executive" options={executives.map((e) => ({ value: e.id, label: e.name }))} />
            )}
            {manage && (
              <ButtonLink href={`/programmes/new?exec=${executive.id}`}>
                <Plus className="size-4" aria-hidden="true" /> New programme
              </ButtonLink>
            )}
          </>
        }
      />
      <LiveRefresh />
      {sp.denied && <div className="mb-4"><Alert tone="warning">You do not have access to that page.</Alert></div>}

      <section aria-label="Summary" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Programmes today" value={active.length} icon={<Layers />} href={`/calendar?date=${today}`} />
        <StatCard
          label={plan.analysis.criticalCount === 1 ? "Conflict today" : "Conflicts today"}
          value={plan.analysis.criticalCount}
          icon={<OctagonAlert />}
          tone={plan.analysis.criticalCount > 0 ? "danger" : "neutral"}
          href={`/travel?date=${today}`}
        />
        <StatCard label="Journeys (7 days)" value={upcomingJourneyCount} icon={<MapPinned />} href="/travel" />
        <StatCard label={user.role === "executive" ? "My open tasks" : "Open tasks"} value={openTaskCount} icon={<CheckSquare />} href="/tasks" />
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <ActionQueue items={queue} />
          {(current || next) && (
            <Card className="border-brand-100">
              <CardBody className="pt-4 sm:pt-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">{current ? "Now" : "Next up"}</p>
                {current ? (
                  <Link href={`/programmes/${current.id}`} className="mt-1 block text-lg font-bold hover:underline">
                    {current.title}
                  </Link>
                ) : (
                  next && (
                    <Link href={`/programmes/${next.id}`} className="mt-1 block text-lg font-bold hover:underline">
                      {next.title}
                    </Link>
                  )
                )}
                <p className="mt-1 text-sm text-muted">
                  {current
                    ? <>Until {formatTime(effectiveEnd(current))} (ends <Countdown to={effectiveEnd(current).toISOString()} initial={`in ${formatDuration(minutesBetween(now, effectiveEnd(current)))}`} />){current.venueName ? ` · ${current.venueName}` : ""}</>
                    : next && <>Starts {formatTime(next.start)} (<Countdown to={next.start.toISOString()} initial={`in ${formatDuration(minutesBetween(now, next.start))}`} />){next.venueName ? ` · ${next.venueName}` : ""}</>}
                </p>
                {nextGap?.latestDeparture && nextGap.travelMinutes !== 0 && (
                  <p className="mt-2 text-sm font-semibold">
                    Leave by {formatTime(nextGap.latestDeparture)} for {active.find((p) => p.id === nextGap.toId)?.title}
                  </p>
                )}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader
              title="Today's schedule"
              description={formatLongDay(now)}
              icon={<CalendarClock />}
              action={
                <Link href={`/calendar?date=${today}`} className="text-sm font-semibold text-brand-700 hover:underline">
                  Full calendar →
                </Link>
              }
            />
            <CardBody>
              {plan.programmes.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">No programmes today.</p>
              ) : (
                <DayTimeline plan={plan} canManage={manage} />
              )}
            </CardBody>
          </Card>
        </div>

        <div className="min-w-0 space-y-5">
          {user.role === "executive" && (
            <Card>
              <CardHeader title="Your PA" icon={<UserRound />} />
              <CardBody>
                {myPas.length === 0 ? (
                  <p className="text-sm text-muted">No PA assigned yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {myPas.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0">
                          <span className="block font-semibold">{a.user.name}</span>
                          <span className="block text-xs text-muted">{a.role === "PRIMARY" ? "Primary PA" : "Backup PA"}</span>
                        </span>
                        <a href={`mailto:${a.user.email}`} className="shrink-0 font-semibold text-brand-700 hover:underline">
                          Email
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader title="Alerts" icon={<OctagonAlert />} />
            <CardBody>
              {plan.analysis.issues.length === 0 ? (
                <p className="text-sm text-muted">No conflicts or warnings for today.</p>
              ) : (
                <IssueList issues={plan.analysis.issues} limit={4} />
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title={user.role === "executive" ? "My tasks" : "Tasks"}
              icon={<CheckSquare />}
              action={
                <Link href="/tasks" className="text-sm font-semibold text-brand-700 hover:underline">
                  View all →
                </Link>
              }
            />
            <CardBody>
              {openTasks.length === 0 ? (
                <p className="text-sm text-muted">Nothing open.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {openTasks.map((t) => (
                    <li key={t.id} className="flex items-center gap-3 py-2">
                      <TaskToggle id={t.id} done={false} title={t.title} />
                      <div className="min-w-0 flex-1">
                        <Link href={`/tasks/${t.id}/edit`} className="block truncate text-sm font-medium hover:underline">
                          {t.title}
                        </Link>
                        {t.dueAt && <p className={`text-xs ${t.dueAt < now ? "font-semibold text-brand-700" : "text-muted"}`}>Due {formatDateTime(t.dueAt)}</p>}
                      </div>
                      {t.priority === "HIGH" && <Badge tone={TASK_PRIORITY.HIGH.tone}>High</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Upcoming travel"
              icon={<MapPinned />}
              action={
                <Link href="/travel" className="text-sm font-semibold text-brand-700 hover:underline">
                  View all →
                </Link>
              }
            />
            <CardBody>
              {upcomingJourneys.length === 0 ? (
                <p className="text-sm text-muted">No journeys planned.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {upcomingJourneys.map((j) => (
                    <li key={j.id} className="py-2.5">
                      <Link href={`/travel/${j.id}`} className="flex items-start justify-between gap-2 hover:underline">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">
                            {j.origin} → {j.destination}
                          </span>
                          <span className="text-xs text-muted">
                            {formatDay(j.plannedDeparture)} · {formatTime(j.plannedDeparture)}
                            {j.segments[0]?.reference ? ` · ${j.segments[0].reference}` : ""}
                          </span>
                        </span>
                        <Badge tone={JOURNEY_STATUS[j.status].tone}>{JOURNEY_STATUS[j.status].label}</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          {monthTotal > 0 && (
            <Card>
              <CardHeader title="This month" description={`${monthTotal} programmes`} icon={<Layers />} />
              <CardBody>
                <div className="flex h-3 overflow-hidden rounded-full bg-canvas" aria-hidden="true">
                  {PROGRAMME_STATUSES.map((s) => {
                    const n = monthStatus.find((r) => r.status === s)?._count ?? 0;
                    return n ? <div key={s} style={{ width: `${(n / monthTotal) * 100}%` }} className={barColor[s]} /> : null;
                  })}
                </div>
                <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  {PROGRAMME_STATUSES.map((s) => {
                    const n = monthStatus.find((r) => r.status === s)?._count ?? 0;
                    return n ? (
                      <li key={s} className="flex items-center justify-between">
                        <span className="flex items-center gap-2">
                          <span className={`size-2.5 rounded-full ${barColor[s]}`} aria-hidden="true" />
                          {PROGRAMME_STATUS[s].label}
                        </span>
                        <span className="font-semibold tabular-nums">{n}</span>
                      </li>
                    ) : null;
                  })}
                </ul>
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

const barColor: Record<string, string> = {
  DRAFT: "bg-line-strong",
  PLANNED: "bg-info-600",
  CONFIRMED: "bg-success-600",
  EN_ROUTE: "bg-warning-600",
  ONGOING: "bg-brand-600",
  COMPLETED: "bg-brand-200",
  CANCELLED: "bg-ink-soft",
  POSTPONED: "bg-muted",
};

function Heading({ name, actions }: { name: string; actions?: React.ReactNode }) {
  return (
    <header className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-sm font-medium text-muted">{formatLongDay(new Date())}</p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-[1.75rem]">
          {greeting()}, {name}
        </h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
