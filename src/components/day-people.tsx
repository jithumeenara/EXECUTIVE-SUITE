import "server-only";
import { UsersRound } from "lucide-react";
import { PeopleEditor } from "@/app/(app)/programmes/people-editor";
import { getCurrentUser } from "@/lib/authz";
import { canFillDay, peopleKey } from "@/lib/day-people";
import { USER_MANAGERS } from "@/lib/permissions";
import { formatTime, istDayRange, todayKey } from "@/lib/time";
import { getDayPeople } from "@/server/day-people";
import { fmt } from "@/i18n";
import { longDay, shortDay } from "@/i18n/dates";
import { dictionaryFor, getLocale } from "@/i18n/server";

/** Who goes along on this day, the drivers of its trips included, in one line, with a button to change it for the office. Others see it only when there is somebody, and so does everybody on a day with nothing on it. */
export async function DayPeopleRow({ executiveId, date, empty, canManage }: { executiveId: string; date: string; empty: boolean; canManage: boolean }) {
  const locale = await getLocale();
  const t = dictionaryFor(locale).people;
  const { people, dayDriver, drivers, options, suggested } = await getDayPeople(executiveId, date, locale);
  // The driver of the day stands in the line above.
  const shown = people.filter((p) => p.key !== dayDriver);
  const canEdit = canManage && canFillDay(date, todayKey());
  if (shown.length + drivers.length === 0 && (empty || !canEdit)) return null;
  // Only these may add somebody to the staff list.
  const addsStaff = canEdit && USER_MANAGERS.includes((await getCurrentUser())?.role ?? "staff");
  const time = (d: Date | null) => (d ? formatTime(d) : "");
  return (
    <div className="flex items-center gap-2 text-sm">
      <UsersRound className="size-4 shrink-0 text-muted" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {shown.length + drivers.length === 0 ? (
          <p className="text-muted">{t.none}</p>
        ) : (
          <ul aria-label={t.title} className="flex flex-wrap gap-x-3 gap-y-0.5 py-1">
            {drivers.map((d) => (
              <li key={d.key} className="min-w-0 break-words">
                <span className="font-semibold">{d.name}</span>
                <span className="text-muted"> · {t.driver}</span>
              </li>
            ))}
            {shown.map((p) => (
              <li key={p.key} className="min-w-0 break-words">
                <span className="font-semibold">{p.name}</span>
                {(p.from || p.until) && (
                  <span className="text-muted"> {p.from && p.until ? `${time(p.from)}–${time(p.until)}` : p.from ? fmt(t.joins, { time: time(p.from) }) : fmt(t.leaves, { time: time(p.until) })}</span>
                )}
                {p.gone && <span className="font-semibold text-warning-600"> · {t.gone}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {canEdit && (
        <PeopleEditor
          executiveId={executiveId}
          date={date}
          description={longDay(istDayRange(date).start, locale)}
          options={[...options, ...people.filter((p) => p.gone).map((p) => ({ key: p.key, name: p.name, what: t.gone }))]}
          drivers={drivers}
          addsStaff={addsStaff}
          chosen={people.map((p) => ({ key: p.key, from: time(p.from), until: time(p.until) }))}
          was={peopleKey(people)}
          suggested={suggested && { day: shortDay(istDayRange(suggested.date).start, locale), keys: suggested.keys }}
        />
      )}
    </div>
  );
}
