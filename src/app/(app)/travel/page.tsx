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
import { JOURNEY_STATUS, PICKUP_STATUS, TRAVEL_MODE } from "@/lib/labels";
import { addDaysKey, formatDay, formatLongDay, formatTime, istDayRange, parseDateKey, todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { getDayPlan } from "@/server/day-plan";

export const metadata: Metadata = { title: "Travel" };

export default async function TravelPage({ searchParams }: PageProps<"/travel">) {
  const user = await requireUser(EVERYONE);
  if (isStaffUser(user)) return <StaffDays user={user} what="travel" date={(await searchParams).date} />;
  const manage = canManage(user);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title="No executive profile available" />;

  const date = typeof sp.date === "string" && parseDateKey(sp.date) ? sp.date : todayKey();
  const plan = await getDayPlan(executive, date);
  const { start } = istDayRange(date);
  const qs = (d: string) => `/travel?date=${d}${executives.length > 1 ? `&exec=${executive.id}` : ""}`;

  const upcoming = await prisma.journey.findMany({
    where: { executiveId: executive.id, plannedDeparture: { gte: start }, status: { notIn: ["CANCELLED", "COMPLETED"] } },
    include: { segments: { orderBy: { position: "asc" } } },
    orderBy: { plannedDeparture: "asc" },
    take: 30,
  });

  return (
    <>
      <PageHeader
        title="Travel"
        description="Day plan with travel checks, and all upcoming journeys."
        actions={
          manage && (
            <>
              <ButtonLink href="/travel/pickups" variant="secondary">
                <CarFront className="size-4" aria-hidden="true" /> Pickup board
              </ButtonLink>
              <ButtonLink href="/travel/fleet" variant="secondary">
                <UsersRound className="size-4" aria-hidden="true" /> Drivers & vehicles
              </ButtonLink>
              <ButtonLink href={`/travel/new?date=${date}&exec=${executive.id}`}>
                <Plus className="size-4" aria-hidden="true" /> Add journey
              </ButtonLink>
            </>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={qs(addDaysKey(date, -1))} className={buttonClass("secondary", "sm")} aria-label="Previous day">
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Link>
        <DateJump value={date} />
        <Link href={qs(addDaysKey(date, 1))} className={buttonClass("secondary", "sm")} aria-label="Next day">
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
        {date !== todayKey() && (
          <Link href={qs(todayKey())} className={buttonClass("ghost", "sm")}>
            Today
          </Link>
        )}
        {executives.length > 1 && <QuerySelect param="exec" value={executive.id} label="Executive" options={executives.map((e) => ({ value: e.id, label: e.name }))} />}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Day plan"
            description={`${formatLongDay(start)} · buffer ${executive.defaultBufferMinutes} min`}
            icon={<Route />}
            action={
              plan.analysis.criticalCount > 0 ? (
                <Badge tone="danger">{plan.analysis.criticalCount} conflict{plan.analysis.criticalCount > 1 ? "s" : ""}</Badge>
              ) : plan.programmes.length > 1 ? (
                <Badge tone={plan.analysis.warningCount ? "warning" : "success"}>{plan.analysis.warningCount ? `${plan.analysis.warningCount} warning${plan.analysis.warningCount > 1 ? "s" : ""}` : "All clear"}</Badge>
              ) : null
            }
          />
          <CardBody className="space-y-4">
            {plan.programmes.length === 0 && plan.journeys.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">No programmes on this day.</p>
            ) : (
              <>
                <IssueBar issues={plan.analysis.issues} className="mb-3" />
                <DayTimeline plan={plan} canManage={manage} />
              </>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Upcoming journeys" icon={<MapPinned />} description={`From ${formatDay(start)}`} />
          <CardBody>
            {upcoming.length === 0 ? (
              <p className="text-sm text-muted">No journeys planned.</p>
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
                          <Badge tone={JOURNEY_STATUS[j.status].tone}>{JOURNEY_STATUS[j.status].label}</Badge>
                        </span>
                        <span className="text-xs text-muted">
                          {formatDay(j.plannedDeparture)} · {formatTime(j.plannedDeparture)}–{formatTime(j.plannedArrival)}
                          {j.segments.length > 0 && ` · ${j.segments.map((s) => (s.reference ? `${TRAVEL_MODE[s.mode]} ${s.reference}` : TRAVEL_MODE[s.mode])).join(" + ")}`}
                        </span>
                      </Link>
                      {pickups.map((s) => (
                        <p key={s.id} className="mt-1">
                          <Badge tone={PICKUP_STATUS[s.pickupStatus].tone}>{PICKUP_STATUS[s.pickupStatus].label}</Badge>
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
