// Schedule and Travel for a staff login: the days they may see, one after another. With "today" or
// "today and tomorrow" there is nothing to choose; with "all days" a week at a time.
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { LiveRefresh } from "@/components/live-refresh";
import { DateJump } from "@/components/pickers";
import { rangeDays } from "@/lib/staff-access";
import { addDaysKey, parseDateKey, todayKey } from "@/lib/time";
import { staffProgrammes, staffTrips, type StaffUser } from "@/server/staff-view";
import { getDictionary, getLocale } from "@/i18n/server";
import { Days } from "./parts";

const WEEK = 7;

export async function StaffDays({ user, what, date }: { user: StaffUser; what: "schedule" | "travel"; date: unknown }) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const d = t.staffDay;
  const { staff } = user;
  const today = todayKey();
  const allowed = rangeDays(staff, today);
  const fixed = allowed?.from ? { from: allowed.from, to: allowed.to } : null;
  const start = typeof date === "string" && parseDateKey(date) ? date : today;
  const { from, to } = fixed ?? { from: start, to: addDaysKey(start, WEEK - 1) };
  const path = what === "schedule" ? "/calendar" : "/travel";
  const days = staff.range === "TODAY" ? d.onlyToday : staff.range === "TODAY_TOMORROW" ? d.onlyTomorrow : null;
  const scope = what === "travel" ? (staff.travel === "ALL" ? d.travelDescAll : d.travelDesc) : null;
  const none = staff.executiveIds.length === 0;
  const [programmes, trips] = await Promise.all([what === "schedule" && !none ? staffProgrammes(user, from, to) : [], what === "travel" && !none ? staffTrips(user, from, to) : []]);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={what === "schedule" ? t.nav.calendar : t.nav.travel} description={[scope, days].filter(Boolean).join(" ") || undefined} />
      <LiveRefresh />
      {none ? (
        <EmptyState title={d.noExecutive} description={d.noExecutiveHint} />
      ) : (
        <>
          {!fixed && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Link href={`${path}?date=${addDaysKey(from, -WEEK)}`} className={buttonClass("secondary", "md", "w-11 shrink-0 px-0")} aria-label={d.earlier}>
                <ChevronLeft className="size-5" aria-hidden="true" />
              </Link>
              <DateJump value={from} />
              <Link href={`${path}?date=${addDaysKey(from, WEEK)}`} className={buttonClass("secondary", "md", "w-11 shrink-0 px-0")} aria-label={d.later}>
                <ChevronRight className="size-5" aria-hidden="true" />
              </Link>
              {from !== today && (
                <Link href={path} className={buttonClass("ghost")}>
                  {t.common.today}
                </Link>
              )}
            </div>
          )}
          <Days from={from} to={to} programmes={programmes} trips={trips} empty={what === "schedule" ? d.nothing : d.noTrips} t={t} locale={locale} names={staff.executiveIds.length > 1} now={new Date()} />
        </>
      )}
    </div>
  );
}
