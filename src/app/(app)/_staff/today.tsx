// Today for a staff login (driver, gunman…): the next trip with its one-tap button, the day in time
// order and their own tasks. Only what the Global Administrator allows (src/server/staff-view.ts).
import Link from "next/link";
import { Navigation } from "lucide-react";
import { Alert, Card, CardBody, CardHeader, EmptyState, buttonClass, cn } from "@/components/ui";
import { LiveRefresh } from "@/components/live-refresh";
import { prisma } from "@/lib/db";
import { directionsUrl } from "@/lib/labels";
import { formatTime, istDateKey, istHour, todayKey } from "@/lib/time";
import { staffProgrammes, staffTrips, type StaffUser } from "@/server/staff-view";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { longDay, shortDay } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { TaskToggle } from "../tasks/task-toggle";
import { DayRows, TripBadge, tripOver } from "./parts";
import { TripButtons } from "./trip-buttons";

export async function StaffToday({ user, denied }: { user: StaffUser; denied: boolean }) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const d = t.staffDay;
  const now = new Date();
  const today = todayKey();
  const h = istHour();
  const hello = fmt(h < 12 ? t.today.morning : h < 17 ? t.today.afternoon : t.today.evening, { name: user.name.split(" ")[0] });
  const [programmes, trips, tasks] = await Promise.all([
    staffProgrammes(user, today, today),
    staffTrips(user, today, today),
    prisma.task.findMany({
      where: { assigneeId: user.id, status: { not: "DONE" } },
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
      take: 5,
      select: { id: true, title: true, dueAt: true },
    }),
  ]);
  const open = trips.filter((x) => !tripOver(x));
  // Their own trips first: that is what they act on.
  const next = open.find((x) => x.own) ?? open[0];
  const leg = next?.legs.find((l) => l.mine) ?? next?.legs[0];
  const when = (at: Date) => (istDateKey(at) === today ? formatTime(at) : `${shortDay(at, locale)} ${formatTime(at)}`);

  return (
    <>
      <header className="mb-5 sm:mb-6">
        <p className="text-sm font-medium text-muted">{longDay(now, locale)}</p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-[1.75rem]">{hello}</h1>
      </header>
      <LiveRefresh />
      {denied && (
        <div className="mb-4">
          <Alert tone="warning">{t.today.denied}</Alert>
        </div>
      )}
      {user.staff.executiveIds.length === 0 ? (
        <EmptyState title={d.noExecutive} description={d.noExecutiveHint} />
      ) : (
        // Phones: next trip → the day → tasks. Wide screens: the day on the left, trip and tasks on the right.
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-5 [&>*]:min-w-0">
          <div className={cn("contents lg:col-span-2 lg:col-start-4 lg:row-start-1 lg:space-y-5", (next || tasks.length > 0) && "lg:block")}>
            {next && (
              <Card aria-labelledby="next-trip" className="order-1 overflow-hidden lg:order-none">
                <div className="p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-3">
                    <h2 id="next-trip" className="text-sm font-semibold text-muted">
                      {next.own ? d.yourNextTrip : d.nextTrip}
                    </h2>
                    <TripBadge trip={next} t={d} />
                  </div>
                  <Link href={`/travel/${next.id}`} className="mt-1 block hover:underline">
                    <span className="block text-3xl font-bold tabular-nums tracking-tight">{when(next.plannedDeparture)}</span>
                    <span className="mt-1 block break-words text-lg font-semibold leading-snug">
                      {next.origin} → {next.destination}
                    </span>
                  </Link>
                  <p className="mt-1 text-sm text-muted">
                    {[next.actualDeparture && fmt(d.left, { time: when(next.actualDeparture) }), fmt(d.arrives, { time: when(next.plannedArrival) }), leg?.vehicleNumber, leg?.pickupPoint && fmt(d.pickup, { place: leg.pickupPoint })]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <div className="space-y-2 border-t border-line bg-canvas/60 p-4 sm:px-5">
                  <TripButtons id={next.id} next={next.actualDeparture ? "arrived" : "departed"} may={next.canMark} />
                  <a href={directionsUrl(leg?.fromPlace ?? next.origin, leg?.toPlace ?? next.destination)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "md", "h-12 w-full")}>
                    <Navigation className="size-4" aria-hidden="true" />
                    {d.directions}
                  </a>
                </div>
              </Card>
            )}
            {tasks.length > 0 && <TaskCard tasks={tasks} t={t} now={now} when={when} />}
          </div>
          <Card className="order-2 overflow-hidden lg:order-none lg:col-span-3 lg:col-start-1 lg:row-start-1">
            <CardHeader title={d.dayTitle} />
            {programmes.length + trips.length === 0 ? (
              <p className="px-4 pb-6 pt-1 text-sm text-muted sm:px-5">{d.nothing}</p>
            ) : (
              <div className="mt-2 border-t border-line">
                <DayRows programmes={programmes} trips={trips} t={t} names={user.staff.executiveIds.length > 1} now={now} />
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

function TaskCard({ tasks, t, now, when }: { tasks: { id: string; title: string; dueAt: Date | null }[]; t: Dictionary; now: Date; when: (at: Date) => string }) {
  return (
    <Card className="order-3 lg:order-none">
      <CardHeader
        title={t.staffDay.tasks}
        action={
          <Link href="/tasks" className="text-sm font-semibold text-brand-700 hover:underline">
            {t.staffDay.allTasks}
          </Link>
        }
      />
      <CardBody className="pt-1">
        <ul className="divide-y divide-line">
          {tasks.map((x) => (
            <li key={x.id} className="flex items-center gap-3 py-2.5">
              <TaskToggle id={x.id} done={false} title={x.title} />
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium">{x.title}</span>
                {x.dueAt && <span className={cn("block text-sm", x.dueAt < now ? "font-semibold text-brand-700" : "text-muted")}>{fmt(x.dueAt < now ? t.staffDay.overdue : t.staffDay.due, { date: when(x.dueAt) })}</span>}
              </span>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
