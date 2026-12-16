// One trip for a staff login: times, the big Departed / Arrived button, the legs and directions.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Navigation, Phone } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, Detail, PageHeader, buttonClass } from "@/components/ui";
import { directionsUrl } from "@/lib/labels";
import { JOURNEY_RECORD_LEAD_HOURS } from "@/lib/programme-timing";
import { formatTime, istDateKey } from "@/lib/time";
import { staffTrip, type StaffUser } from "@/server/staff-view";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { longDay, shortDay } from "@/i18n/dates";
import { TripBadge } from "./parts";
import { TripButtons } from "./trip-buttons";

export async function StaffTripPage({ user, id }: { user: StaffUser; id: string }) {
  const [trip, t, locale] = await Promise.all([staffTrip(user, id), getDictionary(), getLocale()]);
  if (!trip) notFound();
  const d = t.staffDay;
  const day = istDateKey(trip.plannedDeparture);
  const when = (at: Date) => (istDateKey(at) === day ? formatTime(at) : `${shortDay(at, locale)} ${formatTime(at)}`);
  const next = !trip.actualDeparture ? ("departed" as const) : !trip.actualArrival ? ("arrived" as const) : null;
  const early = trip.plannedDeparture.getTime() - JOURNEY_RECORD_LEAD_HOURS * 3600_000 > new Date().getTime();
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        title={`${trip.origin} → ${trip.destination}`}
        description={`${longDay(trip.plannedDeparture, locale)} · ${when(trip.plannedDeparture)}–${when(trip.plannedArrival)}`}
        back={{ href: "/travel", label: t.nav.travel }}
      />
      <div className="space-y-5">
        <Card>
          <CardBody className="space-y-4 pt-2 sm:pt-3">
            <dl>
              <Detail label={d.trip}>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>{trip.actualDeparture ? fmt(d.left, { time: when(trip.actualDeparture) }) : fmt(d.leaves, { time: when(trip.plannedDeparture) })}</span>
                  <span className={trip.actualArrival ? undefined : "font-normal text-muted"}>{trip.actualArrival ? fmt(d.arrived, { time: when(trip.actualArrival) }) : fmt(d.arrives, { time: when(trip.plannedArrival) })}</span>
                  <TripBadge trip={trip} t={d} />
                </span>
              </Detail>
              {trip.toProgramme && (
                <Detail label={d.goesTo}>
                  <Link href={`/programmes/${trip.toProgramme.id}`} className="text-brand-700 hover:underline">
                    {trip.toProgramme.title}
                  </Link>{" "}
                  <span className="text-sm font-normal text-muted">{when(trip.toProgramme.officialStart)}</span>
                </Detail>
              )}
              <Detail label={d.executive}>{trip.executiveName}</Detail>
            </dl>
            {!early && <TripButtons id={trip.id} next={next} may={trip.canMark} withTime />}
          </CardBody>
        </Card>
        {trip.legs.length > 0 && (
          <Card>
            <CardHeader title={d.route} />
            <CardBody className="pt-1">
              <ol className="divide-y divide-line">
                {trip.legs.map((l) => (
                  <li key={l.id} className="space-y-3 py-3 first:pt-1 last:pb-0">
                    <div>
                      <p className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
                        <span>{[d.modes[l.mode], l.reference, l.vehicleNumber].filter(Boolean).join(" · ")}</span>
                        {l.mine && trip.legs.length > 1 && <Badge tone="info">{d.yourTrip}</Badge>}
                      </p>
                      <p className="mt-1 flex gap-3">
                        <span className="w-12 shrink-0 font-bold tabular-nums">{formatTime(l.departAt)}</span>
                        <span className="min-w-0 break-words font-medium">{l.fromPlace}</span>
                      </p>
                      <p className="mt-0.5 flex gap-3">
                        <span className="w-12 shrink-0 font-bold tabular-nums">{formatTime(l.arriveAt)}</span>
                        <span className="min-w-0 break-words font-medium">
                          {l.toPlace}
                          {istDateKey(l.arriveAt) !== day && <span className="font-normal text-muted"> · {shortDay(l.arriveAt, locale)}</span>}
                        </span>
                      </p>
                      {(l.pickupPoint || l.driverName) && (
                        <p className="mt-1 break-words text-sm text-muted">{[l.pickupPoint && fmt(d.pickup, { place: l.pickupPoint }), l.driverName && fmt(d.driver, { name: l.driverName })].filter(Boolean).join(" · ")}</p>
                      )}
                      {l.notes && <p className="mt-1 whitespace-pre-line break-words text-sm">{l.notes}</p>}
                    </div>
                    {(l.mode === "ROAD_OWN_CAR" || l.mode === "ROAD_ARRANGED_CAR" || l.driverPhone) && (
                      <div className="flex flex-wrap gap-2">
                        {(l.mode === "ROAD_OWN_CAR" || l.mode === "ROAD_ARRANGED_CAR") && (
                          <a href={directionsUrl(l.fromPlace, l.toPlace)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "md", "h-12 flex-1")}>
                            <Navigation className="size-4" aria-hidden="true" />
                            {d.directions}
                          </a>
                        )}
                        {l.driverPhone && (
                          <a href={`tel:${l.driverPhone.replace(/[^\d+]/g, "")}`} className={buttonClass("secondary", "md", "h-12 flex-1")}>
                            <Phone className="size-4" aria-hidden="true" />
                            {t.queue.callDriver}
                          </a>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}
