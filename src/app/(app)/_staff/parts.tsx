// Pieces of the staff login's pages (Today, Schedule, Travel): one flat row per programme or trip.
import Link from "next/link";
import { Car, ChevronRight } from "lucide-react";
import { Badge, cn } from "@/components/ui";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { addDaysKey, formatTime, istDayRange, todayKey } from "@/lib/time";
import { listedOn, type StaffProgramme, type StaffTrip } from "@/server/staff-view";
import { fmt, type Locale } from "@/i18n";
import { shortDay } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries/en";

const tripState = (trip: StaffTrip) => (trip.status === "CANCELLED" ? "cancelled" : trip.actualArrival || trip.status === "COMPLETED" ? "done" : trip.actualDeparture ? "onWay" : null);
export const tripOver = (trip: StaffTrip) => ["cancelled", "done"].includes(tripState(trip) ?? "");

export function TripBadge({ trip, t }: { trip: StaffTrip; t: Dictionary["staffDay"] }) {
  const state = tripState(trip);
  if (!state) return null;
  return <Badge tone={state === "onWay" ? "brand" : state === "done" ? "success" : "danger"}>{t[state]}</Badge>;
}

function Row({ href, at, until, title, detail, badge, struck, live, icon }: { href: string; at: Date; until: Date; title: string; detail: string; badge?: React.ReactNode; struck?: boolean; live?: boolean; icon?: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className={cn("flex min-h-16 items-center gap-3 px-4 py-3 transition-colors duration-150 ease-out sm:px-5", live ? "bg-brand-50" : "hover:bg-canvas/60")}>
        <span className="w-12 shrink-0 self-start text-right tabular-nums">
          <span className={cn("block font-bold leading-5", live && "text-brand-700", struck && "font-semibold text-muted")}>{formatTime(at)}</span>
          <span className="block text-xs leading-5 text-muted">{formatTime(until)}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("flex items-start gap-1.5 font-semibold leading-5", struck && "text-muted line-through")}>
            {icon}
            <span className="min-w-0 break-words">{title}</span>
          </span>
          {detail && <span className="mt-0.5 block break-words text-sm text-muted">{detail}</span>}
          {badge && <span className="mt-1.5 block">{badge}</span>}
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
      </Link>
    </li>
  );
}

/** Programmes and trips of one day in time order. `names`: show whose programme it is. */
export function DayRows({ programmes, trips, t, names, now }: { programmes: StaffProgramme[]; trips: StaffTrip[]; t: Dictionary; names: boolean; now: Date }) {
  const d = t.staffDay;
  const rows = [
    ...programmes.map((p) => {
      const end = p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd;
      const struck = p.status === "CANCELLED" || p.status === "POSTPONED";
      return {
        at: p.officialStart,
        node: (
          <Row
            key={`p-${p.id}`}
            href={`/programmes/${p.id}`}
            at={p.officialStart}
            until={end}
            title={p.title}
            detail={[p.venue?.name, names && p.executive.name].filter(Boolean).join(" · ")}
            struck={struck}
            live={!struck && p.status !== "COMPLETED" && p.officialStart <= now && end > now}
            badge={p.status === "PLANNED" ? undefined : <Badge tone={PROGRAMME_STATUS[p.status].tone}>{t.status[p.status]}</Badge>}
          />
        ),
      };
    }),
    ...trips.map((trip) => {
      const leg = trip.legs.find((l) => l.mine) ?? trip.legs[0];
      return {
        at: trip.plannedDeparture,
        node: (
          <Row
            key={`t-${trip.id}`}
            href={`/travel/${trip.id}`}
            at={trip.plannedDeparture}
            until={trip.plannedArrival}
            title={`${trip.origin} → ${trip.destination}`}
            detail={[leg?.vehicleNumber, leg?.pickupPoint && fmt(d.pickup, { place: leg.pickupPoint }), !trip.own && leg?.driverName && fmt(d.driver, { name: leg.driverName }), names && trip.executiveName]
              .filter(Boolean)
              .join(" · ")}
            struck={trip.status === "CANCELLED"}
            icon={
              <>
                <Car className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
                <span className="sr-only">{d.trip}: </span>
              </>
            }
            badge={tripState(trip) && <TripBadge trip={trip} t={d} />}
          />
        ),
      };
    }),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  return <ul className="divide-y divide-line">{rows.map((r) => r.node)}</ul>;
}

/** One section per day from `from` to `to`; an empty day says so in one quiet line. */
export function Days({
  from,
  to,
  programmes = [],
  trips = [],
  empty,
  t,
  locale,
  names,
  now,
}: {
  from: string;
  to: string;
  programmes?: StaffProgramme[];
  trips?: StaffTrip[];
  empty: string;
  t: Dictionary;
  locale: Locale;
  names: boolean;
  now: Date;
}) {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDaysKey(day, 1)) days.push(day);
  const today = todayKey();
  const word = (day: string) => (day === today ? `${t.common.today} · ` : day === addDaysKey(today, 1) ? `${t.common.tomorrow} · ` : "");
  return (
    <div className="space-y-5">
      {days.map((day) => {
        const ps = programmes.filter((p) => listedOn(p.officialStart, from) === day);
        const ts = trips.filter((x) => listedOn(x.plannedDeparture, from) === day);
        return (
          <section key={day} aria-labelledby={`day-${day}`}>
            <h2 id={`day-${day}`} className="mb-2 px-1 text-sm font-semibold text-ink-soft">
              {word(day)}
              {shortDay(istDayRange(day).start, locale)}
            </h2>
            <div className="overflow-hidden rounded-card border border-line/80 bg-surface shadow-card">
              {ps.length + ts.length === 0 ? <p className="px-4 py-4 text-sm text-muted sm:px-5">{empty}</p> : <DayRows programmes={ps} trips={ts} t={t} names={names} now={now} />}
            </div>
          </section>
        );
      })}
    </div>
  );
}
