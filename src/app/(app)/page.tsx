import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, CheckSquare, Layers, MapPinned, OctagonAlert, UserRound } from "lucide-react";
import { AddButton, Alert, Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, StatCard, buttonClass } from "@/components/ui";
import { DayTimeline, IssueList } from "@/components/day-timeline";
import { getDictionary } from "@/i18n/server";
import { QuerySelect } from "@/components/pickers";
import { TaskToggle } from "@/app/(app)/tasks/task-toggle";
import { SwipeRow } from "@/app/(app)/tasks/swipe-row";
import { canManage, executiveFilter, requireUser, taskScope } from "@/lib/authz";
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
import { segmentPhone } from "@/lib/field-crypto";
import { contactsFor } from "@/server/programme-contacts";
import { ContactList } from "@/components/contact-list";
import { expiringDocuments } from "@/lib/fleet";
import { approvableExecutiveIds } from "@/server/change-requests";
import { staffContacts } from "@/server/staff";
import { Avatar } from "@/components/avatar";
import { SaveOfflineDay } from "@/components/offline-day";
import type { OfflineDay } from "@/lib/offline-day";
import { addDaysKey, formatDate, istDateKey, parseDateKey } from "@/lib/time";
import { REPLY_SOON_DAYS } from "@/lib/invitations";
import { nextProgramme, whereNow, type WhereNow, type WhereProgramme } from "@/lib/where-now";

export const metadata: Metadata = { title: "Dashboard" };

function greeting() {
  const h = istHour();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const [user, t] = await Promise.all([requireUser(), getDictionary()]);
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
      ? await prisma.executiveAssignment.findMany({ where: { executiveId: executive.id }, include: { user: { select: { id: true, name: true, email: true } } }, orderBy: { role: "asc" } })
      : [];
  const myPaContacts = await staffContacts(myPas.map((a) => a.user.id));
  // Driver and vehicle documents to renew (office staff only).
  const documents = manage
    ? expiringDocuments(
        await prisma.driver.findMany({ where: { active: true }, select: { id: true, name: true, active: true, licenceExpiry: true } }),
        await prisma.vehicle.findMany({ where: { active: true }, select: { id: true, registration: true, active: true, insuranceExpiry: true, fitnessExpiry: true, pucExpiry: true, permitExpiry: true } }),
        today,
      )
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
  // Where the executive is now, from what was marked (status, Departed / Arrived); not live location.
  const marks = await prisma.programmeStatusEvent.findMany({
    where: { programmeId: { in: plan.programmes.map((p) => p.id) } },
    orderBy: { createdAt: "desc" },
    select: { programmeId: true, fromStatus: true, toStatus: true, createdAt: true },
  });
  // Only real status changes: "running over" is recorded as Ongoing → Ongoing and is not a new mark.
  const whereProgrammes: WhereProgramme[] = plan.planProgrammes.map((p) => ({
    ...p,
    markedAt: marks.find((m) => m.programmeId === p.id && m.toStatus === p.status && m.fromStatus !== m.toStatus)?.createdAt ?? null,
  }));
  const where = whereNow(
    whereProgrammes,
    plan.journeys.map((j) => ({ id: j.id, origin: j.origin, destination: j.destination, toProgrammeId: j.toProgrammeId, plannedArrival: j.plannedArrival, actualDeparture: j.actualDeparture, actualArrival: j.actualArrival })),
    now,
  );
  const hereId = where.kind === "at" || where.kind === "scheduled" ? where.programmeId : where.kind === "travelling" ? where.programmeId : null;
  const nextPlanned = nextProgramme(whereProgrammes, now, where.kind === "at" || where.kind === "scheduled" ? where.programmeId : null);
  const next = nextPlanned ? active.find((p) => p.id === nextPlanned.id) : undefined;
  const nextGap = next ? plan.analysis.gaps.find((g) => g.toId === next.id) : undefined;
  // People to call for the programme they are at (or heading to) and for the next one.
  const cardContacts = await contactsFor([...new Set([hereId, next?.id].filter((v): v is string => Boolean(v)))]);
  const monthTotal = monthStatus.reduce((s, r) => s + r._count, 0);
  // Schedule changes this user may approve (not their own requests).
  const approvable = manage ? await approvableExecutiveIds(user) : [];
  const pendingApprovals =
    approvable === null || approvable.length > 0
      ? await prisma.programmeChangeRequest.count({ where: { status: "PENDING", requestedById: { not: user.id }, ...(approvable === null ? {} : { programme: { executiveId: { in: approvable } } }) } })
      : 0;
  // Invitations whose reply is due within REPLY_SOON_DAYS (src/lib/invitations.ts).
  const replyScope = { ...(await executiveFilter(user)), repliedAt: null, replyBy: { not: null } };
  const [repliesDue, repliesOverdue] = manage
    ? await Promise.all([
        prisma.eventInvitation.count({ where: { ...replyScope, replyBy: { lte: parseDateKey(addDaysKey(today, REPLY_SOON_DAYS - 1))! } } }),
        prisma.eventInvitation.count({ where: { ...replyScope, replyBy: { lt: parseDateKey(today)! } } }),
      ])
    : [0, 0];
  // Read-only copy of today for the offline view (src/lib/offline-day.ts): no phones, notes or finance.
  const offlineDay: OfflineDay = {
    v: 1,
    userId: user.id,
    dateKey: today,
    savedAt: now.toISOString(),
    executive: executive.name,
    items: plan.programmes.map((p) => {
      const f = plan.analysis.forecast[p.id];
      const gap = plan.analysis.gaps.find((g) => g.fromId === p.id);
      return {
        title: p.title,
        start: formatTime(p.officialStart),
        end: formatTime(effectiveEnd(p)),
        venue: p.venue?.name ?? null,
        status: PROGRAMME_STATUS[p.status].label,
        cancelled: p.status === "CANCELLED" || p.status === "POSTPONED",
        lateMinutes: f?.lateMinutes ?? 0,
        leaveBy: gap?.leaveBy && gap.travelMinutes ? formatTime(gap.leaveBy) : null,
      };
    }),
  };
  const queue = buildActionQueue({
    programmes: active,
    pickups: plan.journeys.flatMap((j) =>
      j.segments
        .filter((s) => s.pickupStatus !== "NOT_NEEDED")
        .map((s) => ({ segmentId: s.id, journeyId: j.id, place: s.pickupPoint ?? s.fromPlace, departAt: s.departAt, status: s.pickupStatus, driverName: s.driverName, driverPhone: segmentPhone(s) })),
    ),
    criticalConflicts: plan.analysis.criticalCount,
    overdueTasks: overdueTaskCount,
    pendingApprovals,
    invitationReplies: { due: repliesDue, overdue: repliesOverdue },
    now,
    canManage: manage,
  });

  return (
    <>
      <Heading
        name={firstName}
        add={manage ? { href: `/programmes/new?exec=${executive.id}`, label: "New programme" } : null}
        actions={
          executives.length > 1 ? (
            <QuerySelect param="exec" value={executive.id} label="Executive" options={executives.map((e) => ({ value: e.id, label: e.name }))} />
          ) : undefined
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
          <Card className="border-brand-100" aria-labelledby="where-now">
            <CardBody className="pt-4 sm:pt-5">
              <h2 id="where-now" className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                {user.role === "executive" ? "Now" : `Where ${executive.name} is now`}
              </h2>
              <WhereNowLine where={where} now={now} />
              {next && (
                <div className="mt-3 border-t border-line pt-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Next</p>
                  <Link href={`/programmes/${next.id}`} className="mt-0.5 block font-semibold hover:underline">
                    {next.title}
                  </Link>
                  <p className="text-sm text-muted">
                    Starts {formatTime(next.start)} (<Countdown to={next.start.toISOString()} initial={`in ${formatDuration(minutesBetween(now, next.start))}`} />){next.venueName ? ` · ${next.venueName}` : ""}
                  </p>
                  {(plan.analysis.forecast[next.id]?.lateMinutes ?? 0) > 0 && (
                    <p className="mt-1 text-sm font-semibold text-brand-700">
                      Running late: expected to start about {formatTime(plan.analysis.forecast[next.id].start)} ({formatDuration(plan.analysis.forecast[next.id].lateMinutes)} late)
                    </p>
                  )}
                  {nextGap?.status === "conflict" && !nextGap.leaveBy && (
                    <p className="mt-1 text-sm font-semibold text-brand-700">Clash: not enough time to reach {next.title}</p>
                  )}
                  {nextGap?.leaveBy && nextGap.travelMinutes !== 0 && (
                    <p className="mt-1 text-sm font-semibold">Leave by {formatTime(nextGap.leaveBy)} for {next.title}</p>
                  )}
                </div>
              )}
              {[hereId, next?.id].map((id, i) => {
                const list = id ? cardContacts.get(id) : undefined;
                if (!id || !list?.length || (i === 1 && id === hereId)) return null;
                const name = whereProgrammes.find((p) => p.id === id)?.title ?? "";
                return (
                  <div key={id} className="mt-3 border-t border-line pt-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{i === 1 ? `Contacts for next: ${name}` : "Contacts"}</p>
                    <ContactList contacts={list} showNumbers={false} />
                  </div>
                );
              })}
              <p className="mt-3 text-xs text-muted">From what was marked in the app (programme status, Departed / Arrived), not live location.</p>
            </CardBody>
          </Card>
          <SaveOfflineDay day={offlineDay} />
          <ActionQueue items={queue} />
          {documents.length > 0 && (
            <Card>
              <CardHeader title="Documents to renew" icon={<OctagonAlert />} description="Drivers' licences and vehicle papers ending within 30 days" />
              <CardBody>
                <ul className="divide-y divide-line">
                  {documents.slice(0, 6).map((d) => (
                    <li key={`${d.href}-${d.document}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <Link href={d.href} className="font-semibold hover:underline">
                        {d.owner}: {d.document}
                      </Link>
                      <Badge tone={d.state === "expired" ? "danger" : "warning"}>
                        {d.state === "expired" ? `Expired ${formatDate(d.date)}` : d.days === 0 ? "Ends today" : `Ends in ${d.days} day${d.days === 1 ? "" : "s"}`}
                      </Badge>
                    </li>
                  ))}
                </ul>
                {documents.length > 6 && (
                  <Link href="/travel/fleet" className="mt-2 inline-block text-sm font-semibold text-brand-700 hover:underline">
                    All {documents.length} documents
                  </Link>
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
                      <li key={a.id} className="flex items-center gap-3 text-sm">
                        <Avatar userId={a.user.id} name={a.user.name} photoVersion={myPaContacts.get(a.user.id)?.photoVersion} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{a.user.name}</span>
                          <span className="block text-xs text-muted">{a.role === "PRIMARY" ? "Primary PA" : "Backup PA"}</span>
                        </span>
                        {myPaContacts.get(a.user.id)?.phone && (
                          <a href={`tel:${myPaContacts.get(a.user.id)!.phone!.replace(/\s/g, "")}`} className={buttonClass("secondary", "sm")} aria-label={`Call ${a.user.name}`}>
                            Call
                          </a>
                        )}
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
            <CardHeader title={t.alerts.title} icon={<OctagonAlert />} />
            <CardBody>
              {plan.analysis.issues.length === 0 ? (
                <p className="text-sm text-muted">{t.alerts.none}</p>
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
                    <SwipeRow key={t.id} id={t.id} done={false} className="flex items-center gap-3 py-2">
                      <TaskToggle id={t.id} done={false} title={t.title} />
                      <div className="min-w-0 flex-1">
                        <Link href={`/tasks/${t.id}/edit`} className="block truncate text-sm font-medium hover:underline">
                          {t.title}
                        </Link>
                        {t.dueAt && <p className={`text-xs ${t.dueAt < now ? "font-semibold text-brand-700" : "text-muted"}`}>Due {formatDateTime(t.dueAt)}</p>}
                      </div>
                      {t.priority === "HIGH" && <Badge tone={TASK_PRIORITY.HIGH.tone}>High</Badge>}
                    </SwipeRow>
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

function Heading({ name, actions, add }: { name: string; actions?: React.ReactNode; add?: { href: string; label: string } | null }) {
  return (
    <header className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 sm:mb-6 sm:flex sm:items-end sm:justify-between">
      <div className="min-w-0 sm:mr-auto">
        <p className="text-sm font-medium text-muted">{formatLongDay(new Date())}</p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-[1.75rem]">
          {greeting()}, {name}
        </h1>
      </div>
      {add && (
        <div className="col-start-2 row-start-1 sm:order-last">
          <AddButton href={add.href} label={add.label} />
        </div>
      )}
      {actions && <div className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-1">{actions}</div>}
    </header>
  );
}

/** One line (and a detail line) for "where is the executive now". */
function WhereNowLine({ where, now }: { where: WhereNow; now: Date }) {
  const big = "mt-1 block text-lg font-bold";
  // A time from another day (an overnight journey) carries its date.
  const at = (d: Date) => (istDateKey(d) === istDateKey(now) ? formatTime(d) : formatDateTime(d));
  switch (where.kind) {
    case "at":
      return (
        <>
          <Link href={`/programmes/${where.programmeId}`} className={`${big} hover:underline`}>
            At {where.title}
          </Link>
          <p className="mt-1 text-sm text-muted">
            {where.venue ? `${where.venue} · ` : ""}
            {where.since ? `started ${at(where.since)} · ` : ""}
            {where.overdue ? (
              <span className="font-semibold text-brand-700">expected to end at {formatTime(where.until)}; not marked completed yet</span>
            ) : (
              <>until {formatTime(where.until)} (ends <Countdown to={where.until.toISOString()} initial={`in ${formatDuration(minutesBetween(now, where.until))}`} />)</>
            )}
          </p>
        </>
      );
    case "travelling":
      return (
        <>
          <Link href={where.journeyId ? `/travel/${where.journeyId}` : `/programmes/${where.programmeId}`} className={`${big} hover:underline`}>
            On the way to {where.to}
          </Link>
          <p className="mt-1 text-sm text-muted">
            {where.since ? `Left ${at(where.since)}` : "Marked en route"}
            {where.expectedArrival && !where.overdue ? ` · expected ${at(where.expectedArrival)}` : ""}
          </p>
          {where.overdue && where.expectedArrival && (
            <p className="mt-1 text-sm font-semibold text-warning-600">Expected by {at(where.expectedArrival)}; not marked arrived yet</p>
          )}
        </>
      );
    case "arrived":
      return (
        <>
          <Link href={`/travel/${where.journeyId}`} className={`${big} hover:underline`}>
            Arrived at {where.place}
          </Link>
          <p className="mt-1 text-sm text-muted">At {at(where.at)}</p>
        </>
      );
    case "finished":
      return (
        <>
          <Link href={`/programmes/${where.programmeId}`} className={`${big} hover:underline`}>
            Finished {where.title}
          </Link>
          <p className="mt-1 text-sm text-muted">
            {[where.venue, where.at ? `marked completed ${at(where.at)}` : null].filter(Boolean).join(" · ") || "Marked completed"}
          </p>
        </>
      );
    case "scheduled":
      return (
        <>
          <Link href={`/programmes/${where.programmeId}`} className={`${big} hover:underline`}>
            Should be at {where.title}
          </Link>
          <p className="mt-1 text-sm text-muted">
            {where.venue ? `${where.venue} · ` : ""}until {formatTime(where.until)} · <span className="font-semibold text-warning-600">not marked started yet</span>
          </p>
          {where.last && <p className="mt-1 text-sm text-muted">Last marked: {lastMark(where.last, at)}</p>}
        </>
      );
    default:
      return <p className={big}>No programme on right now</p>;
  }
}

function lastMark(w: Exclude<WhereNow, { kind: "scheduled" | "none" }>, at: (d: Date) => string): string {
  switch (w.kind) {
    case "finished":
      return `completed ${w.title}${w.at ? ` at ${at(w.at)}` : ""}`;
    case "arrived":
      return `arrived at ${w.place} at ${at(w.at)}`;
    case "at":
      return `started ${w.title}; not marked completed`;
    case "travelling":
      return `on the way to ${w.to}`;
  }
}
