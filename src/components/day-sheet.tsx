import { AlertTriangle, CalendarDays, CheckCircle2, ChevronDown, OctagonAlert } from "lucide-react";
import { Card, CardBody, cn } from "@/components/ui";
import { DayPeopleRow } from "@/components/day-people";
import { DayTimeline, IssueList } from "@/components/day-timeline";
import type { DayPlan } from "@/server/day-plan";
import type { Issue } from "@/lib/conflicts";
import { istDayRange } from "@/lib/time";
import { fmt } from "@/i18n";
import { longDay } from "@/i18n/dates";
import { dictionaryFor, getLocale } from "@/i18n/server";
import type { Dictionary } from "@/i18n/dictionaries/en";

/**
 * One day on one card: the date, one line that says whether the day works (tap it for what does not),
 * who goes along, then programmes, travel and drivers in time order.
 */
export async function DaySheet({ plan, date, executiveId, canManage, nav, today }: { plan: DayPlan; date: string; executiveId: string; canManage: boolean; nav?: React.ReactNode; /** "Today" link, on another day. */ today?: React.ReactNode }) {
  const locale = await getLocale();
  const t = dictionaryFor(locale);
  const total = plan.analysis.programmes.length;
  const count = total === 1 ? t.calendar.oneProgramme : total === 0 ? t.calendar.noProgrammes : fmt(t.calendar.programmes, { count: total });
  const empty = plan.programmes.length === 0 && plan.journeys.length === 0;
  return (
    <Card>
      <div className="flex items-center gap-3 px-4 pt-4 sm:px-5 sm:pt-5">
        <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700 sm:size-14" aria-hidden="true">
          <span className="text-2xl font-bold leading-none tabular-nums">{Number(date.slice(8))}</span>
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold leading-snug">{longDay(istDayRange(date).start, locale)}</h2>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
            {count}
            {today}
          </p>
        </div>
        {nav}
      </div>
      <CardBody className="space-y-3">
        {total > 0 && <DayState issues={plan.analysis.issues} t={t} />}
        <DayPeopleRow executiveId={executiveId} date={date} empty={empty} canManage={canManage} />
        {empty ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted">
            <CalendarDays className="size-8 text-line-strong" aria-hidden="true" />
            {t.calendar.nothing}
          </div>
        ) : (
          <DayTimeline plan={plan} canManage={canManage} />
        )}
      </CardBody>
    </Card>
  );
}

/** Green, amber or red in one line. With something to say it opens to the alerts; a clash is open already, so what is wrong needs no tap. */
function DayState({ issues, t }: { issues: Issue[]; t: Dictionary }) {
  if (issues.length === 0) {
    return (
      <p className="flex min-h-11 items-center gap-2.5 rounded-xl bg-success-50 px-3 text-sm font-semibold text-success-600">
        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
        {t.alerts.none}
      </p>
    );
  }
  const critical = issues.filter((i) => i.severity === "critical").length;
  const rest = issues.length - critical;
  const text = [
    critical > 0 && (critical === 1 ? t.calendar.oneConflict : fmt(t.calendar.conflicts, { count: critical })),
    rest > 0 && (rest === 1 ? t.alerts.oneCheck : fmt(t.alerts.checks, { count: rest })),
  ].filter(Boolean);
  const Icon = critical ? OctagonAlert : AlertTriangle;
  return (
    <details className="group/state" open={critical > 0 || undefined}>
      <summary className={cn("flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded-xl px-3 text-sm font-semibold [&::-webkit-details-marker]:hidden", critical ? "bg-brand-50 text-brand-700" : "bg-warning-50 text-warning-600")}>
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">{text.join(" · ")}</span>
        <ChevronDown className="size-4 shrink-0 transition-transform duration-200 ease-out group-open/state:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <div className="pt-2">
        <IssueList issues={issues} />
      </div>
    </details>
  );
}
