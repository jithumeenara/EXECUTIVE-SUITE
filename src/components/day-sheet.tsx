import { CalendarDays, CheckCircle2 } from "lucide-react";
import { Card, CardBody } from "@/components/ui";
import { ConfirmBadge, ConfirmDay } from "@/components/day-confirm";
import { DayDriverRow } from "@/components/day-driver";
import { DayPeopleRow } from "@/components/day-people";
import { DayTimeline, IssueBar } from "@/components/day-timeline";
import { getDayConfirmation } from "@/server/day-confirmation";
import { pageViewer } from "@/server/programme-privacy";
import { getCurrentUser } from "@/lib/authz";
import type { DayPlan } from "@/server/day-plan";
import { istDayRange } from "@/lib/time";
import { fmt } from "@/i18n";
import { longDay } from "@/i18n/dates";
import { dictionaryFor, getLocale } from "@/i18n/server";

/**
 * One day on one card: the date (confirmed or not), the alerts in one line, who goes along, then
 * programmes, travel and drivers in time order, and the button that confirms the day.
 */
export async function DaySheet({ plan, date, executiveId, canManage, nav, today }: { plan: DayPlan; date: string; executiveId: string; canManage: boolean; nav?: React.ReactNode; /** "Today" link, on another day. */ today?: React.ReactNode }) {
  const locale = await getLocale();
  const t = dictionaryFor(locale);
  const total = plan.analysis.programmes.length;
  const count = total === 1 ? t.calendar.oneProgramme : total === 0 ? t.calendar.noProgrammes : fmt(t.calendar.programmes, { count: total });
  const empty = plan.programmes.length === 0 && plan.journeys.length === 0;
  const me = await getCurrentUser();
  // Nobody signed in sees no page; a viewer with no rights keeps the open part only.
  const viewer = me ? await pageViewer(me) : ({ id: "", role: "staff" } as const);
  const confirm = { confirmation: await getDayConfirmation(executiveId, date, viewer, me?.role ?? null), executiveId, date, canManage };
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
            <ConfirmBadge state={confirm.confirmation.state} />
          </p>
        </div>
        {nav}
      </div>
      <CardBody className="space-y-3">
        {total > 0 && plan.analysis.issues.length === 0 && (
          <p className="flex items-center gap-2 text-sm font-semibold text-success-600">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            {t.alerts.none}
          </p>
        )}
        <IssueBar issues={plan.analysis.issues} />
        <DayDriverRow executiveId={executiveId} date={date} empty={empty} canManage={canManage} />
        <DayPeopleRow executiveId={executiveId} date={date} empty={empty} canManage={canManage} />
        {empty ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted">
            <CalendarDays className="size-8 text-line-strong" aria-hidden="true" />
            {t.calendar.nothing}
          </div>
        ) : (
          <DayTimeline plan={plan} canManage={canManage} />
        )}
        <ConfirmDay {...confirm} clashes={plan.analysis.issues.filter((i) => i.severity === "critical").length} />
      </CardBody>
    </Card>
  );
}
