import { LivePosition } from "@/components/live-position";
import { LiveRefresh } from "@/components/live-refresh";
import { LockForm, QuickActionForm } from "@/components/form";
import { MapFold } from "@/components/map-fold";
import { AlertBar, type AlertItem } from "@/components/alert-bar";
import { roadMapUrl } from "@/lib/google-maps";
import { liveNow } from "@/server/live-location";
import { embedKey } from "@/server/google-maps";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Car, FileText, Gauge, Pencil, Plane, Plus, TrainFront } from "lucide-react";
import { CallButton } from "@/components/call-buttons";
import { Badge, ButtonLink, Card, CardBody, CardHeader, Detail, PageHeader, buttonClass } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { EVERYONE, canManage, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { isStaffUser } from "@/server/staff-view";
import { StaffTripPage } from "../../_staff/trip";
import { prisma } from "@/lib/db";
import { seesJourney } from "@/server/programme-privacy";
import { journeyTravelMinutes } from "@/lib/conflicts";
import { JOURNEY_STATUSES, JOURNEY_STATUS, PICKUP_STATUS, directionsUrl } from "@/lib/labels";
import { formatTime, istDateKey } from "@/lib/time";
import { getSpeedAlertKmh, getTravelDefaults } from "@/server/system-settings";
import { isRoadOnly, journeyDistance } from "@/server/trip";
import { deleteJourney, deleteSegment, setJourneyStatus, setPickupStatus } from "../actions";
import { TripForm } from "./trip-form";
import { LegArrivedButton, LegDelayButton, TicketForm, TicketRemove } from "./leg-forms";
import { segmentPhone } from "@/lib/field-crypto";
import { journeyTooEarly } from "@/lib/programme-timing";
import { legTimes, transferChecks } from "@/lib/leg-delay";
import { formatBytes } from "@/lib/attachment-rules";
import { fmt, type Locale } from "@/i18n";
import { longDay, shortDay } from "@/i18n/dates";
import { dictionaryFor, getLocale } from "@/i18n/server";
import { durationText } from "@/lib/issue-text";

export async function generateMetadata(): Promise<Metadata> {
  return { title: dictionaryFor(await getLocale()).trip.title };
}

const NEXT_PICKUP: Partial<Record<keyof typeof PICKUP_STATUS, keyof typeof PICKUP_STATUS>> = {
  PENDING: "CONFIRMED",
  CONFIRMED: "DRIVER_ARRIVED",
  DRIVER_ARRIVED: "PICKED_UP",
};

const TICKETS_PER_LEG = 5;

function ModeIcon({ mode }: { mode: string }) {
  const cls = "size-5";
  if (mode === "TRAIN") return <TrainFront className={cls} aria-hidden="true" />;
  if (mode === "FLIGHT") return <Plane className={cls} aria-hidden="true" />;
  return <Car className={cls} aria-hidden="true" />;
}

/** Day and time in the page language; the time alone when it is the trip's own day. */
function when(d: Date, day: string, locale: Locale) {
  return istDateKey(d) === day ? formatTime(d) : `${shortDay(d, locale)} ${formatTime(d)}`;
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
        segments: { orderBy: { position: "asc" }, include: { tickets: { orderBy: { createdAt: "asc" }, select: { id: true, fileName: true, sizeBytes: true } } } },
        executive: true,
        fromProgramme: { select: { id: true, title: true, officialEnd: true, expectedEnd: true, venue: { select: { latitude: true, longitude: true } } } },
        toProgramme: { select: { id: true, title: true, officialStart: true, venue: { select: { latitude: true, longitude: true } } } },
      },
    })
    .catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!j || (visible && !visible.includes(j.executiveId))) notFound();
  if (!(await seesJourney(user, j.id))) notFound();

  const locale = await getLocale();
  const d = dictionaryFor(locale);
  const t = d.trip;
  const words = d.travel;
  const day = istDateKey(j.plannedDeparture);
  const defaults = await getTravelDefaults();

  const travel = journeyTravelMinutes(j);
  const times = legTimes(j.segments, defaults);
  const changes = transferChecks(j.segments, defaults);
  const buffer = j.executive.defaultBufferMinutes;
  const mustArriveBy = j.toProgramme ? new Date(j.toProgramme.officialStart.getTime() - buffer * 60_000) : null;
  // What counts: the time it arrived, else the expected arrival of the last leg (delays carried along), else the plan.
  const expectedArrival = j.actualArrival ?? times.at(-1)?.expectedArrive ?? j.plannedArrival;
  const lateLegs = times.filter((x) => x.shift > 0).length;

  const alerts: AlertItem[] = [];
  if (mustArriveBy && j.toProgramme && j.status !== "CANCELLED" && expectedArrival > mustArriveBy) {
    alerts.push({
      critical: true,
      title: fmt(t.late.title, { title: j.toProgramme.title }),
      detail: fmt(t.late.detail, { arrive: when(expectedArrival, day, locale), by: when(mustArriveBy, day, locale), title: j.toProgramme.title, start: formatTime(j.toProgramme.officialStart), buffer: durationText(buffer, locale) }),
    });
  }
  for (const c of changes) {
    const next = j.segments[c.index];
    alerts.push({
      critical: false,
      title: fmt(t.late.change, { have: durationText(Math.max(0, c.have), locale), a: c.index, b: c.index + 1, need: durationText(c.needed, locale) }),
      detail: fmt(t.late.changeDetail, { b: c.index + 1, time: formatTime(next.departAt), place: next.mode === "FLIGHT" ? t.late.airport : t.late.station, need: durationText(c.needed, locale) }),
    });
  }

  const road = isRoadOnly(j);
  const distance = road ? journeyDistance(j) : null;
  const speedLimit = await getSpeedAlertKmh();
  const mapOnPage = road ? roadMapUrl(await embedKey(), j.origin, j.destination) : null;
  // Live location (Telegram) while this trip is today's or on its way, for the office only.
  const now = new Date();
  const under = j.status !== "CANCELLED" && !j.actualArrival && (j.actualDeparture !== null || day === istDateKey(now));
  const live = manage && under ? await liveNow(j.executiveId, user, now) : [];
  const there = j.toProgramme?.venue;
  const nextTap = j.status === "CANCELLED" ? null : !j.actualDeparture ? "departed" : !j.actualArrival ? "arrived" : null;

  return (
    <>
      {under && <LiveRefresh />}
      <PageHeader
        title={`${j.origin} → ${j.destination}`}
        description={`${longDay(j.plannedDeparture, locale)} · ${formatTime(j.plannedDeparture)}–${formatTime(j.plannedArrival)} · ${durationText(travel, locale)}`}
        back={{ href: "/travel", label: t.back }}
        actions={
          manage && (
            <ButtonLink href={`/travel/${j.id}/edit`} variant="secondary">
              <Pencil className="size-4" aria-hidden="true" /> {t.edit}
            </ButtonLink>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <AlertBar items={alerts} clashes={(n) => fmt(t.late.clashes, { n })} checks={(n) => fmt(t.late.checks, { n })} />

          {j.status !== "CANCELLED" && (
            <Card>
              <CardHeader title={t.marks.title} icon={<Gauge />} description={t.marks.desc} />
              <CardBody className="space-y-4">
                <dl className="grid gap-x-6 sm:grid-cols-2">
                  <Detail label={t.marks.departed}>{j.actualDeparture ? when(j.actualDeparture, day, locale) : <span className="font-normal text-muted">{t.marks.notYet}</span>}</Detail>
                  <Detail label={t.marks.arrived}>{j.actualArrival ? when(j.actualArrival, day, locale) : <span className="font-normal text-muted">{t.marks.notYet}</span>}</Detail>
                  {road && (
                    <Detail label={t.marks.distance}>
                      {distance ? (
                        <>
                          {distance.km} km <span className="text-sm font-normal text-muted">({t.marks.source[distance.source]})</span>
                        </>
                      ) : (
                        <span className="font-normal text-muted">{t.marks.unknownKm}</span>
                      )}
                    </Detail>
                  )}
                  {j.averageSpeedKmh !== null && (
                    <Detail label={t.marks.speed}>
                      {j.averageSpeedKmh} km/h{" "}
                      {j.averageSpeedKmh > speedLimit ? <Badge tone="danger">{fmt(t.marks.above, { n: speedLimit })}</Badge> : <Badge tone="success">{t.marks.within}</Badge>}
                    </Detail>
                  )}
                </dl>
                {!road && <p className="text-sm text-muted">{t.marks.noSpeed}</p>}
                <TripForm journeyId={j.id} next={nextTap} />
                <MapFold url={mapOnPage} name={`${j.origin} → ${j.destination}`} />
              </CardBody>
              <LivePosition executiveId={j.executiveId} people={live} to={there?.latitude != null && there.longitude != null ? { name: j.destination, latitude: there.latitude, longitude: there.longitude } : null} />
            </Card>
          )}

          <Card>
            <CardHeader
              title={t.legs.title}
              description={j.segments.length === 0 ? t.legs.none : j.segments.length === 1 ? t.legs.one : fmt(t.legs.count, { n: j.segments.length })}
              action={
                manage && (
                  <Link href={`/travel/${j.id}/segments/new`} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
                    <Plus className="size-4" aria-hidden="true" /> {t.legs.add}
                  </Link>
                )
              }
            />
            <CardBody>
              {j.segments.length === 0 ? (
                <p className="text-sm text-muted">{t.legs.empty}</p>
              ) : (
                <ol className="space-y-3">
                  {j.segments.map((s, i) => {
                    const next = NEXT_PICKUP[s.pickupStatus];
                    const x = times[i];
                    const phone = segmentPhone(s);
                    const car = s.mode === "ROAD_OWN_CAR" || s.mode === "ROAD_ARRANGED_CAR";
                    const open = j.status !== "CANCELLED" && !s.arrivedAt;
                    return (
                      <li key={s.id} id={`leg-${s.id}`} className="scroll-mt-20 rounded-xl border border-line p-3 sm:p-4">
                        <div className="flex items-start gap-3">
                          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
                            <ModeIcon mode={s.mode} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold">
                                {words.mode[s.mode]}
                                {s.reference && ` ${s.reference}`}
                              </p>
                              {s.pickupStatus !== "NOT_NEEDED" && <Badge tone={PICKUP_STATUS[s.pickupStatus].tone}>{words.pickupStatus[s.pickupStatus]}</Badge>}
                            </div>
                            <p className="text-sm break-words">
                              {s.fromPlace} {formatTime(s.departAt)} → {s.toPlace} {formatTime(s.arriveAt)}
                            </p>
                            {s.arrivedAt ? (
                              <p className="mt-1 text-sm font-semibold text-success-600">{fmt(t.legs.arrivedAt, { time: when(s.arrivedAt, day, locale) })}</p>
                            ) : x.shift > 0 ? (
                              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                                <Badge tone="warning">{fmt(t.legs.lateBy, { late: durationText(x.shift, locale) })}</Badge>
                                <span className="font-semibold">{fmt(t.legs.expected, { time: when(x.expectedArrive, day, locale) })}</span>
                                {x.carried > s.delayMinutes && <span className="text-muted">{t.legs.carried}</span>}
                              </p>
                            ) : null}
                            {s.delayNote && !s.arrivedAt && <p className="mt-1 text-sm text-muted break-words">{s.delayNote}</p>}
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
                              {s.bookingRef && <span>{fmt(s.mode === "TRAIN" ? t.legs.pnr : t.legs.booking, { ref: s.bookingRef })}</span>}
                              {s.seat && <span>{fmt(t.legs.seat, { seat: s.seat })}</span>}
                              {s.distanceKm != null && <span>{s.distanceKm} km</span>}
                              {s.driverName && <span>{fmt(t.legs.driver, { name: s.driverName })}</span>}
                              {s.vehicleNumber && <span>{s.vehicleNumber}</span>}
                              {s.pickupPoint && <span>{fmt(t.legs.pickup, { place: s.pickupPoint })}</span>}
                            </div>
                            {s.notes && <p className="mt-1 text-sm text-muted break-words">{s.notes}</p>}

                            {s.tickets.length > 0 && (
                              <div className="mt-2">
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t.legs.tickets}</p>
                                <ul className="mt-1 space-y-1">
                                  {s.tickets.map((tk) => (
                                    <li key={tk.id} className="flex flex-wrap items-center gap-2">
                                      <a href={`/api/tickets/${tk.id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
                                        <FileText className="size-4 shrink-0" aria-hidden="true" />
                                        <span className="truncate">{tk.fileName}</span>
                                        <span className="shrink-0 text-muted">({formatBytes(tk.sizeBytes)})</span>
                                      </a>
                                      {manage && <TicketRemove id={tk.id} name={tk.fileName} />}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {phone && <CallButton phone={phone}>{t.legs.callDriver}</CallButton>}
                              {car && (
                                <a href={directionsUrl(s.fromPlace, s.toPlace)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
                                  {t.legs.directions}
                                </a>
                              )}
                              {manage && open && now >= s.departAt && <LegArrivedButton id={s.id} />}
                              {manage && open && <LegDelayButton id={s.id} minutes={s.delayMinutes} />}
                              {manage && next && (
                                <LockForm action={setPickupStatus}>
                                  <input type="hidden" name="id" value={s.id} />
                                  <input type="hidden" name="status" value={next} />
                                  <button type="submit" className={buttonClass("primary", "sm")}>
                                    {fmt(t.legs.mark, { status: words.pickupStatus[next] })}
                                  </button>
                                </LockForm>
                              )}
                              {manage && s.tickets.length < TICKETS_PER_LEG && <TicketForm segmentId={s.id} />}
                              {manage && (
                                <>
                                  <Link href={`/travel/${j.id}/segments/${s.id}/edit`} className={buttonClass("ghost", "sm")}>
                                    {t.legs.edit}
                                  </Link>
                                  <LockForm action={deleteSegment}>
                                    <input type="hidden" name="id" value={s.id} />
                                    <input type="hidden" name="journeyId" value={j.id} />
                                    <ConfirmSubmit message={t.legs.removeAsk} variant="secondary">
                                      {t.legs.remove}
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
            <CardHeader title={t.journey.title} action={<Badge tone={JOURNEY_STATUS[j.status].tone}>{words.journeyStatus[j.status]}</Badge>} />
            <CardBody>
              <dl>
                <Detail label={t.journey.executive}>{j.executive.name}</Detail>
                {j.fromProgramme && (
                  <Detail label={t.journey.after}>
                    <Link href={`/programmes/${j.fromProgramme.id}`} className="text-brand-700 hover:underline">
                      {j.fromProgramme.title}
                    </Link>
                  </Detail>
                )}
                {j.toProgramme && (
                  <Detail label={t.journey.before}>
                    <Link href={`/programmes/${j.toProgramme.id}`} className="text-brand-700 hover:underline">
                      {j.toProgramme.title}
                    </Link>{" "}
                    <span className="text-sm font-normal text-muted">{fmt(t.journey.starts, { time: formatTime(j.toProgramme.officialStart) })}</span>
                  </Detail>
                )}
                <Detail label={t.journey.departure}>{when(j.plannedDeparture, day, locale)}</Detail>
                <Detail label={t.journey.arrival}>{when(j.plannedArrival, day, locale)}</Detail>
                {!j.actualArrival && lateLegs > 0 && (
                  <Detail label={t.journey.expectedArrival}>
                    <span className="text-warning-600">{when(expectedArrival, day, locale)}</span>
                  </Detail>
                )}
                <Detail label={t.journey.travel}>{durationText(travel, locale)}</Detail>
                {j.notes && (
                  <Detail label={t.journey.notes}>
                    <span className="whitespace-pre-line font-normal">{j.notes}</span>
                  </Detail>
                )}
              </dl>
              {manage && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {JOURNEY_STATUSES.filter((s) => s !== j.status && !journeyTooEarly(s, j.plannedDeparture)).map((s) => (
                    <QuickActionForm key={s} action={setJourneyStatus}>
                      <input type="hidden" name="id" value={j.id} />
                      <input type="hidden" name="status" value={s} />
                      <button type="submit" className={buttonClass(s === "CANCELLED" ? "danger" : "secondary", "sm")}>
                        {words.journeyStatus[s]}
                      </button>
                    </QuickActionForm>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
          {manage && (
            <LockForm action={deleteJourney} className="flex justify-end">
              <input type="hidden" name="id" value={j.id} />
              <ConfirmSubmit message={t.journey.removeAsk}>{t.journey.remove}</ConfirmSubmit>
            </LockForm>
          )}
        </div>
      </div>
    </>
  );
}
