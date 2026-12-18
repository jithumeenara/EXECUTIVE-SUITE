import type { Metadata } from "next";
import Link from "next/link";
import { CarFront, UsersRound, ChevronLeft, ChevronRight, MapPinned, Plus, Route } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { DayTimeline, IssueBar } from "@/components/day-timeline";
import { DateJump, QuerySelect } from "@/components/pickers";
import { EVERYONE, canManage, requireUser } from "@/lib/authz";
import { isStaffUser } from "@/server/staff-view";
import { StaffDays } from "../_staff/days";
import { prisma } from "@/lib/db";
import { JOURNEY_STATUS, PICKUP_STATUS } from "@/lib/labels";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { longDay, shortDay } from "@/i18n/dates";
import { addDaysKey, formatTime, istDayRange, parseDateKey, todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { getDayPlan } from "@/server/day-plan";
import { PlanTrips } from "./plan-trips";
import { journeyWhere, pageViewer } from "@/server/programme-privacy";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).travel.title };
}

export default async function TravelPage({ searchParams }: PageProps<"/travel">) {
  const [user, dict, locale] = await Promise.all([requireUser(EVERYONE), getDictionary(), getLocale()]);
  const tr = dict.travel;
  const t = tr.page;
  if (isStaffUser(user)) return <StaffDays user={user} what="travel" date={(await searchParams).date} />;
  const manage = canManage(user);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title={t.noExecutive} />;

  const date = typeof sp.date === "string" && parseDateKey(sp.date) ? sp.date : todayKey();
  const viewer = await pageViewer(user);
  const plan = await getDayPlan(executive, date, viewer);
  const { start } = istDayRange(date);
  const qs = (d: string) => `/travel?date=${d}${executives.length > 1 ? `&exec=${executive.id}` : ""}`;

  const upcoming = await prisma.journey.findMany({
    where: { executiveId: executive.id, plannedDeparture: { gte: start }, status: { notIn: ["CANCELLED", "COMPLETED"] }, ...journeyWhere(viewer) },
    include: { segments: { orderBy: { position: "asc" } } },
    orderBy: { plannedDeparture: "asc" },
    take: 30,
  });

  return (
    <>
      <PageHeader
        title={tr.title}
        description={tr.desc}
        actions={
          manage && (
            <>
              <ButtonLink href="/travel/pickups" variant="secondary">
                <CarFront className="size-4" aria-hidden="true" /> {t.pickupBoard}
              </ButtonLink>
              <ButtonLink href="/travel/fleet" variant="secondary">
                <UsersRound className="size-4" aria-hidden="true" /> {t.fleet}
              </ButtonLink>
              <ButtonLink href={`/travel/new?date=${date}&exec=${executive.id}`}>
                <Plus className="size-4" aria-hidden="true" /> {t.addJourney}
              </ButtonLink>
            </>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={qs(addDaysKey(date, -1))} className={buttonClass("secondary", "sm")} aria-label={t.prevDay}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Link>
        <DateJump value={date} />
        <Link href={qs(addDaysKey(date, 1))} className={buttonClass("secondary", "sm")} aria-label={t.nextDay}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
        {date !== todayKey() && (
          <Link href={qs(todayKey())} className={buttonClass("ghost", "sm")}>
            {t.today}
          </Link>
        )}
        {executives.length > 1 && <QuerySelect param="exec" value={executive.id} label={t.executive} options={executives.map((e) => ({ value: e.id, label: e.name }))} />}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title={t.dayPlan}
            description={fmt(t.dayDesc, { day: longDay(start, locale), min: executive.defaultBufferMinutes })}
            icon={<Route />}
            action={
              plan.analysis.criticalCount > 0 ? (
                <Badge tone="danger">{plan.analysis.criticalCount > 1 ? fmt(t.conflicts, { count: plan.analysis.criticalCount }) : t.oneConflict}</Badge>
              ) : plan.programmes.length > 1 ? (
                <Badge tone={plan.analysis.warningCount ? "warning" : "success"}>{plan.analysis.warningCount ? (plan.analysis.warningCount > 1 ? fmt(t.warnings, { count: plan.analysis.warningCount }) : t.oneWarning) : t.allClear}</Badge>
              ) : null
            }
          />
          <CardBody className="space-y-4">
            {plan.programmes.length === 0 && plan.journeys.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">{t.noProgrammes}</p>
            ) : (
              <>
                <IssueBar issues={plan.analysis.issues} className="mb-3" />
                <DayTimeline plan={plan} canManage={manage} />
                {manage && <PlanTrips plan={plan} executiveId={executive.id} date={date} />}
              </>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t.upcoming} icon={<MapPinned />} description={fmt(t.from, { day: shortDay(start, locale) })} />
          <CardBody>
            {upcoming.length === 0 ? (
              <p className="text-sm text-muted">{t.noJourneys}</p>
            ) : (
              <ul className="divide-y divide-line">
                {upcoming.map((j) => {
                  const pickups = j.segments.filter((s) => s.pickupStatus !== "NOT_NEEDED");
                  return (
                    <li key={j.id} className="py-3">
                      <Link href={`/travel/${j.id}`} className="block hover:underline">
                        <span className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold">
                            {j.origin} → {j.destination}
                          </span>
                          <Badge tone={JOURNEY_STATUS[j.status].tone}>{tr.journeyStatus[j.status]}</Badge>
                        </span>
                        <span className="text-xs text-muted">
                          {shortDay(j.plannedDeparture, locale)} · {formatTime(j.plannedDeparture)}–{formatTime(j.plannedArrival)}
                          {j.segments.length > 0 && ` · ${j.segments.map((s) => (s.reference ? `${tr.mode[s.mode]} ${s.reference}` : tr.mode[s.mode])).join(" + ")}`}
                        </span>
                      </Link>
                      {pickups.map((s) => (
                        <p key={s.id} className="mt-1">
                          <Badge tone={PICKUP_STATUS[s.pickupStatus].tone}>{tr.pickupStatus[s.pickupStatus]}</Badge>
                        </p>
                      ))}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
