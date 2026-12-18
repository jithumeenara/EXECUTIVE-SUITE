// Today: one calm page. Where the executive is now and what is next, what needs the PA, and the
// day in time order. Everything else lives under Schedule, Staff, Money and More.
import type { Metadata } from "next";
import Link from "next/link";
import { ProgrammeLink } from "@/components/programme-link";
import { isBusyId } from "@/lib/programme-privacy";
import { ChevronRight, MapPin, Phone } from "lucide-react";
import { Alert, Card, CardBody, CardHeader, EmptyState, ButtonLink, cn } from "@/components/ui";
import { ConfirmDay } from "@/components/day-confirm";
import { DayDriverRow } from "@/components/day-driver";
import { DayPeopleRow } from "@/components/day-people";
import { DayTimeline, IssueBar } from "@/components/day-timeline";
import { QuerySelect } from "@/components/pickers";
import { ActionQueue } from "@/components/action-queue";
import { Countdown } from "@/components/countdown";
import { LivePosition } from "@/components/live-position";
import { LiveRefresh } from "@/components/live-refresh";
import { CallButton } from "@/components/call-buttons";
import { ContactList } from "@/components/contact-list";
import { Avatar } from "@/components/avatar";
import { SaveOfflineDay } from "@/components/offline-day";
import { EVERYONE, canManage, executiveFilter, requireUser, taskScope } from "@/lib/authz";
import { isStaffUser } from "@/server/staff-view";
import { prisma } from "@/lib/db";
import { effectiveEnd } from "@/lib/conflicts";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { addDaysKey, formatDateTime, formatTime, istDateKey, istHour, parseDateKey, todayKey } from "@/lib/time";
import { countdownText } from "@/lib/countdown-text";
import { durationText } from "@/lib/issue-text";
import { segmentPhone } from "@/lib/field-crypto";
import { expiringDocuments } from "@/lib/fleet";
import { buildActionQueue } from "@/lib/action-queue";
import { REPLY_SOON_DAYS } from "@/lib/invitations";
import type { OfflineDay } from "@/lib/offline-day";
import { nextProgramme, whereNow, type WhereNow, type WhereProgramme } from "@/lib/where-now";
import { resolveExecutive } from "@/server/executives";
import { CONFIRM_FROM_HOUR } from "@/lib/day-confirm";
import { getDayConfirmation } from "@/server/day-confirmation";
import { liveNow } from "@/server/live-location";
import { getDayPlan } from "@/server/day-plan";
import { venueOptions } from "@/server/options";
import { mapsReady } from "@/server/google-maps";
import { quickStart } from "@/lib/quick-add";
import { QuickAdd } from "./programmes/quick-add";
import { getTravelDefaults } from "@/server/system-settings";
import { contactsFor } from "@/server/programme-contacts";
import { approvableExecutiveIds } from "@/server/change-requests";
import { staffContacts } from "@/server/staff";
import { fmt, type Locale } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { longDay } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { StaffToday } from "./_staff/today";
import { fullWhere, linkedWhere, pageViewer } from "@/server/programme-privacy";

type T = Dictionary;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).today.title };
}

export default async function TodayPage({ searchParams }: PageProps<"/">) {
  const [user, t, locale] = await Promise.all([requireUser(EVERYONE), getDictionary(), getLocale()]);
  const sp = await searchParams;
  if (isStaffUser(user)) return <StaffToday user={user} denied={Boolean(sp.denied)} />;
  const manage = canManage(user);
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  const now = new Date();
  const h = istHour();
  const hello = fmt(h < 12 ? t.today.morning : h < 17 ? t.today.afternoon : t.today.evening, { name: user.name.split(" ")[0] });

  if (!executive) {
    return (
      <>
        <Heading date={longDay(now, locale)} hello={hello} />
        {user.role === "pa" ? (
          <EmptyState title={t.today.noExecPa} description={t.today.noExecPaHint} />
        ) : manage ? (
          <EmptyState title={t.today.noExecAdmin} description={t.today.noExecAdminHint} action={<ButtonLink href="/settings/executives/new">{t.today.addExecutive}</ButtonLink>} />
        ) : (
          <EmptyState title={t.today.noExecSelf} description={t.today.noExecSelfHint} />
        )}
      </>
    );
  }

  const today = todayKey();
  const viewer = await pageViewer(user);
  const plan = await getDayPlan(executive, today, viewer);
  const nothing = plan.programmes.length === 0 && plan.journeys.length === 0;
  const active = plan.analysis.programmes;

  // Where the executive is now, from what was marked (status, Departed / Arrived); never live location.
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
  const hereId = where.kind === "at" || where.kind === "scheduled" || where.kind === "travelling" ? where.programmeId : null;
  const nextPlanned = nextProgramme(whereProgrammes, now, where.kind === "at" || where.kind === "scheduled" ? where.programmeId : null);
  const next = nextPlanned ? active.find((p) => p.id === nextPlanned.id) : undefined;
  const nextGap = next ? plan.analysis.gaps.find((g) => g.toId === next.id) : undefined;
  // Who shares a live location now (Telegram): for the office only. The distance is to where they go now.
  const live = manage ? await liveNow(executive.id, viewer, now) : [];
  const goingTo = plan.programmes.find((p) => p.id === (where.kind === "travelling" ? (where.programmeId ?? next?.id) : next?.id))?.venue;
  const contactIds = [...new Set([hereId, next?.id].filter((v): v is string => Boolean(v)))];
  const cardContacts = await contactsFor(contactIds);
  // People to call, grouped under the programme they belong to (now, then next).
  const contactGroups = contactIds
    .map((id) => ({ id, title: whereProgrammes.find((p) => p.id === id)?.title ?? "", list: cardContacts.get(id) ?? [] }))
    .filter((g) => g.list.length > 0);
  const contactCount = contactGroups.reduce((n, g) => n + g.list.length, 0);

  // What needs the PA (each item one line; the card is hidden when there is nothing).
  const taskWhere = { AND: [await taskScope(user)] };
  const approvable = manage ? await approvableExecutiveIds(user) : [];
  const replyScope = { ...(await executiveFilter(user)), repliedAt: null, replyBy: { not: null }, AND: [linkedWhere(user)] };
  const [overdueTasks, pendingApprovals, repliesDue, repliesOverdue, documents, myPas, venues] = await Promise.all([
    prisma.task.count({ where: { ...taskWhere, status: { not: "DONE" }, dueAt: { lt: now } } }),
    approvable === null || approvable.length > 0
      ? prisma.programmeChangeRequest.count({ where: { status: "PENDING", requestedById: { not: user.id }, programme: { ...(approvable === null ? {} : { executiveId: { in: approvable } }), ...fullWhere(user) } } })
      : 0,
    manage ? prisma.eventInvitation.count({ where: { ...replyScope, replyBy: { lte: parseDateKey(addDaysKey(today, REPLY_SOON_DAYS - 1))! } } }) : 0,
    manage ? prisma.eventInvitation.count({ where: { ...replyScope, replyBy: { lt: parseDateKey(today)! } } }) : 0,
    manage
      ? Promise.all([
          prisma.driver.findMany({ where: { active: true, isDriver: true, licenceExpiry: { not: null } }, select: { id: true, name: true, active: true, licenceExpiry: true } }),
          prisma.vehicle.findMany({ where: { active: true }, select: { id: true, registration: true, active: true, insuranceExpiry: true, fitnessExpiry: true, pucExpiry: true, permitExpiry: true } }),
        ]).then(([d, v]) => expiringDocuments(d, v, today).length)
      : 0,
    user.role === "executive"
      ? prisma.executiveAssignment.findMany({ where: { executiveId: executive.id }, include: { user: { select: { id: true, name: true } } }, orderBy: { role: "asc" } })
      : [],
    manage ? venueOptions() : [],
  ]);
  // From the afternoon: has tomorrow been looked through?
  const tomorrow = addDaysKey(today, 1);
  const tomorrowPlan = manage && h >= CONFIRM_FROM_HOUR ? await getDayPlan(executive, tomorrow, viewer) : null;
  const tomorrowState = tomorrowPlan && (await getDayConfirmation(executive.id, tomorrow, viewer, user.role));
  const confirmation = await getDayConfirmation(executive.id, today, viewer, user.role);
  const paContacts = await staffContacts(myPas.map((a) => a.user.id));
  const queue = buildActionQueue({
    // A "Busy" programme is not theirs to mark or postpone.
    programmes: active.filter((p) => !isBusyId(p.id)),
    pickups: plan.journeys.flatMap((j) =>
      j.segments
        .filter((s) => s.pickupStatus !== "NOT_NEEDED")
        .map((s) => ({ segmentId: s.id, journeyId: j.id, place: s.pickupPoint ?? s.fromPlace, departAt: s.departAt, status: s.pickupStatus, driverName: s.driverName, driverPhone: segmentPhone(s) })),
    ),
    // Clashes already show in the day list and under Alerts: not a third time here.
    criticalConflicts: 0,
    overdueTasks,
    pendingApprovals,
    invitationReplies: { due: repliesDue, overdue: repliesOverdue },
    documents,
    tomorrow: tomorrowPlan && tomorrowState?.fingerprint ? { state: tomorrowState.state, date: tomorrow, programmes: tomorrowPlan.analysis.programmes.filter((p) => p.status !== "DRAFT").length } : null,
    now,
    canManage: manage,
  });

  // Read-only copy of today for the offline view (src/lib/offline-day.ts): no phones, notes or money.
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

  // Nothing beside the day: it takes the whole width.
  const wide = user.role !== "executive" && queue.length === 0;
  const lateBy = next ? (plan.analysis.forecast[next.id]?.lateMinutes ?? 0) : 0;

  return (
    <>
      <Heading
        date={longDay(now, locale)}
        hello={hello}
        add={manage && <QuickAdd google={await mapsReady()} executive={{ id: executive.id, name: executive.name }} showName={executives.length > 1} venues={venues} date={today} start={quickStart(true, formatTime(now))} today={today} label={t.today.add} minutes={(await getTravelDefaults()).programmeMinutes} />}
        picker={executives.length > 1 ? <QuerySelect param="exec" value={executive.id} label={t.today.executive} options={executives.map((e) => ({ value: e.id, label: e.name }))} /> : undefined}
      />
      <LiveRefresh />
      <SaveOfflineDay day={offlineDay} />
      {sp.denied && (
        <div className="mb-4">
          <Alert tone="warning">{t.today.denied}</Alert>
        </div>
      )}

      {/* Phones: now → needs you → the day with its alerts. Wide screens: now and the day on the left,
          needs you on the right (in view while scrolling). Row 1 is as tall as "now". */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-5 lg:grid-rows-[auto_1fr] [&>*]:min-w-0">
        <div className={cn("order-1 lg:order-none", wide ? "lg:col-span-5" : "lg:col-span-3")}>
          {/* Now and next */}
          <Card aria-labelledby="now-title" className="overflow-hidden">
            <div className="px-4 pb-4 pt-4 sm:px-5 sm:pt-5">
              <h2 id="now-title" className="text-xs font-semibold uppercase tracking-wide text-muted">
                {user.role === "executive" ? t.today.now : fmt(t.today.whereIs, { name: executive.name })}
              </h2>
              <NowLine where={where} now={now} t={t} locale={locale} />
            </div>
            <LivePosition executiveId={executive.id} people={live} to={goingTo?.latitude != null && goingTo.longitude != null ? { name: goingTo.name, latitude: goingTo.latitude, longitude: goingTo.longitude } : null} />
            {next && (
              <div className="border-t border-line bg-canvas/60 px-4 py-3.5 sm:px-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t.today.next}</p>
                <ProgrammeLink id={next.id} className="mt-0.5 flex items-center gap-3 hover:underline">
                  <span className="w-12 shrink-0 text-lg font-bold tabular-nums">{formatTime(next.start)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{next.title}</span>
                    <span className="block truncate text-sm text-muted">
                      <Countdown to={next.start.toISOString()} initial={countdownText(next.start.getTime() - now.getTime(), locale)} locale={locale} />
                      {next.venueName ? ` · ${next.venueName}` : ""}
                    </span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
                </ProgrammeLink>
                {(lateBy > 0 || (nextGap?.leaveBy && nextGap.travelMinutes !== 0) || (nextGap?.status === "conflict" && !nextGap.leaveBy)) && (
                  <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm font-semibold">
                    {lateBy > 0 && (
                      <span className="text-brand-700">{fmt(t.today.late, { time: formatTime(plan.analysis.forecast[next.id].start), late: durationText(lateBy, locale) })}</span>
                    )}
                    {nextGap?.status === "conflict" && !nextGap.leaveBy && <span className="text-brand-700">{t.today.clash}</span>}
                    {nextGap?.leaveBy && nextGap.travelMinutes !== 0 && (
                      <span className={nextGap.status === "conflict" ? "text-brand-700" : "text-ink"}>{fmt(t.today.leaveBy, { time: formatTime(nextGap.leaveBy) })}</span>
                    )}
                  </p>
                )}
              </div>
            )}
            {contactCount > 0 && (
              <details className="group border-t border-line px-4 py-3 sm:px-5">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-ink-soft [&::-webkit-details-marker]:hidden">
                  <Phone className="size-4 text-muted" aria-hidden="true" />
                  <span className="flex-1">
                    {t.today.contacts} ({contactCount})
                  </span>
                  <ChevronRight className="size-4 text-muted transition-transform duration-200 ease-out group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
                </summary>
                <div className="mt-3 space-y-4">
                  {contactGroups.map((g) => (
                    <div key={g.id}>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{fmt(t.today.contactsFor, { title: g.title })}</p>
                      <ContactList contacts={g.list} showNumbers={false} />
                    </div>
                  ))}
                </div>
              </details>
            )}
            {where.kind !== "none" && <p className="border-t border-line px-4 py-2 text-xs text-muted sm:px-5">{t.today.fromMarks}</p>}
          </Card>

        </div>
        {/* Right column on wide screens (stays in view): what needs doing. */}
        <div className={cn("contents lg:sticky lg:top-8 lg:col-span-2 lg:col-start-4 lg:row-span-2 lg:row-start-1 lg:block lg:space-y-5", wide && "lg:hidden")}>
          {user.role === "executive" && (
            <Card className="order-2 lg:order-none">
              <CardHeader title={t.today.yourPa} />
              <CardBody className="pt-1">
                {myPas.length === 0 ? (
                  <p className="text-sm text-muted">{t.today.noPa}</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {myPas.map((a) => {
                      const phone = paContacts.get(a.user.id)?.phone;
                      return (
                        <li key={a.id} className="flex items-center gap-3 py-2.5 text-sm">
                          <Avatar userId={a.user.id} name={a.user.name} photoVersion={paContacts.get(a.user.id)?.photoVersion} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{a.user.name}</span>
                            <span className="block text-xs text-muted">{a.role === "PRIMARY" ? t.today.primaryPa : t.today.backupPa}</span>
                          </span>
                          {phone && (
                            <CallButton phone={phone} label={`${t.today.call} ${a.user.name}`}>
                              {t.today.call}
                            </CallButton>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}
          <div className="order-2 lg:order-none">
            <ActionQueue items={queue} exec={executive.id} />
          </div>
        </div>
        <div className={cn("order-3 lg:order-none", wide ? "lg:col-span-5" : "lg:col-span-3")}>
          {/* The day in time order; travel between programmes is one line, tap to open. */}
          <Card>
            <CardHeader
              title={t.today.dayTitle}
              action={
                <Link href={`/calendar?view=day&date=${today}&exec=${executive.id}`} className="text-sm font-semibold text-brand-700 hover:underline">
                  {t.today.openSchedule}
                </Link>
              }
            />
            <CardBody className="space-y-3 pt-2">
              <IssueBar issues={plan.analysis.issues} />
              <DayDriverRow executiveId={executive.id} date={today} empty={nothing} canManage={manage} />
              <DayPeopleRow executiveId={executive.id} date={today} empty={nothing} canManage={manage} />
              {nothing ? <p className="py-6 text-center text-sm text-muted">{t.today.noProgrammes}</p> : <DayTimeline plan={plan} canManage={manage} />}
              <ConfirmDay confirmation={confirmation} executiveId={executive.id} date={today} canManage={manage} clashes={plan.analysis.issues.filter((i) => i.severity === "critical").length} ask={false} />
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}

function Heading({ date, hello, add, picker }: { date: string; hello: string; add?: React.ReactNode; picker?: React.ReactNode }) {
  return (
    <header className="mb-5 sm:mb-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted">{date}</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-[1.75rem]">{hello}</h1>
        </div>
        {add}
      </div>
      {picker && <div className="mt-3">{picker}</div>}
    </header>
  );
}

/** "Where is the executive now", one big line and one small line. */
function NowLine({ where, now, t, locale }: { where: WhereNow; now: Date; t: T; locale: Locale }) {
  const d = t.today;
  // A time from another day (an overnight journey) carries its date.
  const at = (x: Date) => (istDateKey(x) === istDateKey(now) ? formatTime(x) : formatDateTime(x));
  const big = "mt-1 block text-xl font-bold leading-snug";
  const small = "mt-1 text-sm text-muted";
  const warn = "font-semibold text-warning-600";
  switch (where.kind) {
    case "at":
      return (
        <>
          <ProgrammeLink id={where.programmeId} className={cn(big, "hover:underline")}>
            {fmt(d.at, { title: where.title })}
          </ProgrammeLink>
          <p className={cn(small, "first-letter:uppercase")}>
            {[where.venue, where.since ? fmt(d.startedAt, { time: at(where.since) }) : null, fmt(d.until, { time: formatTime(where.until) })].filter(Boolean).join(" · ")}
            {where.overdue ? (
              <span className={cn("block", warn)}>{fmt(d.overrun, { time: formatTime(where.until) })}</span>
            ) : (
              <>
                {" · "}
                <Countdown to={where.until.toISOString()} initial={countdownText(where.until.getTime() - now.getTime(), locale, "left")} locale={locale} kind="left" />
              </>
            )}
          </p>
        </>
      );
    case "travelling":
      return (
        <>
          <Link href={where.journeyId ? `/travel/${where.journeyId}` : `/programmes/${where.programmeId}`} className={cn(big, "hover:underline")}>
            {fmt(d.travelling, { place: where.to })}
          </Link>
          <p className={small}>
            {where.since ? fmt(d.leftAt, { time: at(where.since) }) : d.markedEnRoute}
            {where.expectedArrival && !where.overdue ? ` · ${fmt(d.expectedAt, { time: at(where.expectedArrival) })}` : ""}
          </p>
          {where.overdue && where.expectedArrival && <p className={cn("mt-1 text-sm", warn)}>{fmt(d.lateArrival, { time: at(where.expectedArrival) })}</p>}
        </>
      );
    case "arrived":
      return (
        <>
          <Link href={`/travel/${where.journeyId}`} className={cn(big, "hover:underline")}>
            {fmt(d.arrived, { place: where.place })}
          </Link>
          <p className={small}>{fmt(d.arrivedAt, { time: at(where.at) })}</p>
        </>
      );
    case "finished":
      return (
        <>
          <ProgrammeLink id={where.programmeId} className={cn(big, "hover:underline")}>
            {fmt(d.finished, { title: where.title })}
          </ProgrammeLink>
          {(where.venue || where.at) && <p className={small}>{[where.venue, where.at ? fmt(d.finishedAt, { time: at(where.at) }) : null].filter(Boolean).join(" · ")}</p>}
        </>
      );
    case "scheduled":
      return (
        <>
          <ProgrammeLink id={where.programmeId} className={cn(big, "hover:underline")}>
            {fmt(d.scheduled, { title: where.title })}
          </ProgrammeLink>
          <p className={cn(small, "first-letter:uppercase")}>
            {where.venue && (
              <>
                <MapPin className="mr-1 inline size-3.5 align-[-2px]" aria-hidden="true" />
                {where.venue} ·{" "}
              </>
            )}
            {fmt(d.until, { time: formatTime(where.until) })} · <span className={warn}>{d.notStarted}</span>
          </p>
          {where.last && <p className={small}>{fmt(d.lastMark, { what: lastMark(where.last, d, at) })}</p>}
        </>
      );
    default:
      return <p className={cn(big, "text-ink-soft")}>{d.none}</p>;
  }
}

function lastMark(w: Exclude<WhereNow, { kind: "scheduled" | "none" }>, d: T["today"], at: (x: Date) => string): string {
  switch (w.kind) {
    case "finished":
      return `${fmt(d.lastFinished, { title: w.title })}${w.at ? ` · ${at(w.at)}` : ""}`;
    case "arrived":
      return `${fmt(d.lastArrived, { place: w.place })} · ${at(w.at)}`;
    case "at":
      return fmt(d.lastAt, { title: w.title });
    case "travelling":
      return fmt(d.lastTravelling, { place: w.to });
  }
}
