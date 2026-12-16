import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Car, Gauge, Pencil, Phone, Plane, Plus, TrainFront } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, Detail, PageHeader, buttonClass } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { EVERYONE, canManage, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { isStaffUser } from "@/server/staff-view";
import { StaffTripPage } from "../../_staff/trip";
import { prisma } from "@/lib/db";
import { journeyTravelMinutes } from "@/lib/conflicts";
import { JOURNEY_STATUSES, JOURNEY_STATUS, PICKUP_STATUS, TRAVEL_MODE, directionsUrl } from "@/lib/labels";
import { formatDateTime, formatDuration, formatLongDay, formatTime } from "@/lib/time";
import { getSpeedAlertKmh } from "@/server/system-settings";
import { DISTANCE_SOURCE_LABEL, isRoadOnly, journeyDistance } from "@/server/trip";
import { deleteJourney, deleteSegment, setJourneyStatus, setPickupStatus } from "../actions";
import { TripForm } from "./trip-form";
import { segmentPhone } from "@/lib/field-crypto";
import { journeyTooEarly } from "@/lib/programme-timing";

export const metadata: Metadata = { title: "Journey" };

const NEXT_PICKUP: Partial<Record<keyof typeof PICKUP_STATUS, keyof typeof PICKUP_STATUS>> = {
  PENDING: "CONFIRMED",
  CONFIRMED: "DRIVER_ARRIVED",
  DRIVER_ARRIVED: "PICKED_UP",
};

function ModeIcon({ mode }: { mode: string }) {
  const cls = "size-5";
  if (mode === "TRAIN") return <TrainFront className={cls} aria-hidden="true" />;
  if (mode === "FLIGHT") return <Plane className={cls} aria-hidden="true" />;
  return <Car className={cls} aria-hidden="true" />;
}

export default async function JourneyPage({ params }: PageProps<"/travel/[id]">) {
  const user = await requireUser(EVERYONE);
  const manage = canManage(user);
  const { id } = await params;
  if (isStaffUser(user)) return <StaffTripPage user={user} id={id} />;
  const j = await prisma.journey
    .findUnique({
      where: { id },
      include: {
        segments: { orderBy: { position: "asc" } },
        executive: true,
        fromProgramme: { select: { id: true, title: true, officialEnd: true, expectedEnd: true, venue: { select: { latitude: true, longitude: true } } } },
        toProgramme: { select: { id: true, title: true, officialStart: true, venue: { select: { latitude: true, longitude: true } } } },
      },
    })
    .catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!j || (visible && !visible.includes(j.executiveId))) notFound();

  const travel = journeyTravelMinutes(j);
  const mustArriveBy = j.toProgramme ? new Date(j.toProgramme.officialStart.getTime() - j.executive.defaultBufferMinutes * 60_000) : null;
  const lastArrival = j.segments.at(-1)?.arriveAt ?? j.plannedArrival;
  const late = mustArriveBy && lastArrival > mustArriveBy;
  const road = isRoadOnly(j);
  const distance = road ? journeyDistance(j) : null;
  const speedLimit = await getSpeedAlertKmh();
  const nextTap = j.status === "CANCELLED" ? null : !j.actualDeparture ? "departed" : !j.actualArrival ? "arrived" : null;

  return (
    <>
      <PageHeader
        title={`${j.origin} → ${j.destination}`}
        description={`${formatLongDay(j.plannedDeparture)} · ${formatTime(j.plannedDeparture)}–${formatTime(j.plannedArrival)} · ${formatDuration(travel)}`}
        back={{ href: "/travel", label: "Travel" }}
        actions={
          manage && (
            <ButtonLink href={`/travel/${j.id}/edit`} variant="secondary">
              <Pencil className="size-4" aria-hidden="true" /> Edit
            </ButtonLink>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {late && mustArriveBy && (
            <div role="alert" className="rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-700">
              <p className="font-semibold">Arrives too late</p>
              <p>
                Planned arrival {formatTime(lastArrival)} is after {formatTime(mustArriveBy)} ({j.toProgramme?.title} starts {formatTime(j.toProgramme!.officialStart)}, buffer {j.executive.defaultBufferMinutes} min).
              </p>
            </div>
          )}

          {j.status !== "CANCELLED" && (
            <Card>
              <CardHeader title="Trip" icon={<Gauge />} description="Tap when the car leaves and when it arrives" />
              <CardBody className="space-y-4">
                <dl className="grid gap-x-6 sm:grid-cols-2">
                  <Detail label="Departed">{j.actualDeparture ? formatDateTime(j.actualDeparture) : <span className="font-normal text-muted">Not yet</span>}</Detail>
                  <Detail label="Arrived">{j.actualArrival ? formatDateTime(j.actualArrival) : <span className="font-normal text-muted">Not yet</span>}</Detail>
                  {road && (
                    <Detail label="Distance">
                      {distance ? (
                        <>
                          {distance.km} km <span className="text-sm font-normal text-muted">({DISTANCE_SOURCE_LABEL[distance.source]})</span>
                        </>
                      ) : (
                        <span className="font-normal text-muted">Unknown: add the km to the legs</span>
                      )}
                    </Detail>
                  )}
                  {j.averageSpeedKmh !== null && (
                    <Detail label="Average speed">
                      {j.averageSpeedKmh} km/h{" "}
                      {j.averageSpeedKmh > speedLimit ? <Badge tone="danger">Above {speedLimit} km/h</Badge> : <Badge tone="success">Within limit</Badge>}
                    </Detail>
                  )}
                </dl>
                {!road && <p className="text-sm text-muted">This journey includes a train or flight, so no average speed is worked out.</p>}
                <TripForm journeyId={j.id} next={nextTap} />
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader
              title="Legs"
              description={j.segments.length ? `${j.segments.length} leg${j.segments.length > 1 ? "s" : ""}` : "No legs yet"}
              action={
                manage && (
                  <Link href={`/travel/${j.id}/segments/new`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
                    <Plus className="size-4" aria-hidden="true" /> Add leg
                  </Link>
                )
              }
            />
            <CardBody>
              {j.segments.length === 0 ? (
                <p className="text-sm text-muted">Add the car, train or flight legs of this journey.</p>
              ) : (
                <ol className="space-y-3">
                  {j.segments.map((s) => {
                    const next = NEXT_PICKUP[s.pickupStatus];
                    return (
                      <li key={s.id} id={`leg-${s.id}`} className="scroll-mt-20 rounded-xl border border-line p-3 sm:p-4">
                        <div className="flex items-start gap-3">
                          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
                            <ModeIcon mode={s.mode} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold">
                                {TRAVEL_MODE[s.mode]}
                                {s.reference && ` ${s.reference}`}
                              </p>
                              {s.pickupStatus !== "NOT_NEEDED" && <Badge tone={PICKUP_STATUS[s.pickupStatus].tone}>{PICKUP_STATUS[s.pickupStatus].label}</Badge>}
                            </div>
                            <p className="text-sm">
                              {s.fromPlace} {formatTime(s.departAt)} → {s.toPlace} {formatTime(s.arriveAt)}
                            </p>
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
                              {s.bookingRef && <span>{s.mode === "TRAIN" ? "PNR" : "Booking"} {s.bookingRef}</span>}
                              {s.seat && <span>Seat {s.seat}</span>}
                              {s.distanceKm != null && <span>{s.distanceKm} km</span>}
                              {s.driverName && <span>Driver {s.driverName}</span>}
                              {s.vehicleNumber && <span>{s.vehicleNumber}</span>}
                              {s.pickupPoint && <span>Pickup: {s.pickupPoint}</span>}
                            </div>
                            {s.notes && <p className="mt-1 text-sm text-muted">{s.notes}</p>}
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {segmentPhone(s) && (
                                <a href={`tel:${segmentPhone(s)!.replace(/\s/g, "")}`} className={buttonClass("secondary", "sm")}>
                                  <Phone className="size-4" aria-hidden="true" /> Call driver
                                </a>
                              )}
                              {(s.mode === "ROAD_OWN_CAR" || s.mode === "ROAD_ARRANGED_CAR") && (
                                <a href={directionsUrl(s.fromPlace, s.toPlace)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
                                  Directions
                                </a>
                              )}
                              {manage && next && (
                                <LockForm action={setPickupStatus}>
                                  <input type="hidden" name="id" value={s.id} />
                                  <input type="hidden" name="status" value={next} />
                                  <button type="submit" className={buttonClass("primary", "sm")}>
                                    Mark {PICKUP_STATUS[next].label.toLowerCase()}
                                  </button>
                                </LockForm>
                              )}
                              {manage && (
                                <>
                                  <Link href={`/travel/${j.id}/segments/${s.id}/edit`} className={buttonClass("ghost", "sm")}>
                                    Edit
                                  </Link>
                                  <LockForm action={deleteSegment}>
                                    <input type="hidden" name="id" value={s.id} />
                                    <input type="hidden" name="journeyId" value={j.id} />
                                    <ConfirmSubmit message="Remove this leg?" variant="secondary">
                                      Remove
                                    </ConfirmSubmit>
                                  </LockForm>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Journey" action={<Badge tone={JOURNEY_STATUS[j.status].tone}>{JOURNEY_STATUS[j.status].label}</Badge>} />
            <CardBody>
              <dl>
                <Detail label="Executive">{j.executive.name}</Detail>
                {j.fromProgramme && (
                  <Detail label="After">
                    <Link href={`/programmes/${j.fromProgramme.id}`} className="text-brand-700 hover:underline">
                      {j.fromProgramme.title}
                    </Link>
                  </Detail>
                )}
                {j.toProgramme && (
                  <Detail label="Before">
                    <Link href={`/programmes/${j.toProgramme.id}`} className="text-brand-700 hover:underline">
                      {j.toProgramme.title}
                    </Link>{" "}
                    <span className="text-sm font-normal text-muted">starts {formatTime(j.toProgramme.officialStart)}</span>
                  </Detail>
                )}
                <Detail label="Departure">{formatDateTime(j.plannedDeparture)}</Detail>
                <Detail label="Arrival">{formatDateTime(j.plannedArrival)}</Detail>
                <Detail label="Travel time">{formatDuration(travel)}</Detail>
                {j.notes && <Detail label="Notes"><span className="whitespace-pre-line font-normal">{j.notes}</span></Detail>}
              </dl>
              {manage && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {JOURNEY_STATUSES.filter((s) => s !== j.status && !journeyTooEarly(s, j.plannedDeparture)).map((s) => (
                    <form key={s} action={setJourneyStatus}>
                      <input type="hidden" name="id" value={j.id} />
                      <input type="hidden" name="status" value={s} />
                      <button type="submit" className={buttonClass(s === "CANCELLED" ? "danger" : "secondary", "sm")}>
                        {JOURNEY_STATUS[s].label}
                      </button>
                    </form>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
          {manage && (
            <LockForm action={deleteJourney} className="flex justify-end">
              <input type="hidden" name="id" value={j.id} />
              <ConfirmSubmit message="Delete this journey and all its legs?">Delete journey</ConfirmSubmit>
            </LockForm>
          )}
        </div>
      </div>
    </>
  );
}
