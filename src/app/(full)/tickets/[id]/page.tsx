import { carsAtHome } from "@/server/day-cars";
import { io } from "next/cache";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { signedIn } from "@/components/page-boundary";
import { PdfPages } from "@/components/pdf-view";
import { RideSheet, TicketFileDrop, TicketMarks, TicketRemove, TicketSheet } from "@/components/ticket-forms";
import { CarPhoto, RideLinkRow, RideSent } from "@/components/ride-links";
import { CallLink, WhatsAppLink } from "@/components/ui/contact";
import { Icon } from "@/components/ui/icons";
import { BackLink, PageHeader } from "@/components/ui/page";
import { clockWords, dmy, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { byRailOrAir } from "@/lib/journey-rules";
import { whatsappDigits } from "@/lib/tel";
import { formatTime, istDateKey, istDayRange, toInputDateTime } from "@/lib/time";
import type { PersonRole } from "@/lib/trip-rules";
import type { CurrentUser } from "@/lib/authz";
import { carToStation, legPage } from "@/server/journeys";
import { maySee, programmeOfLeg } from "@/server/private";
import { notTheMember } from "@/server/member-people";
import { callablePeople, rideLinksOf } from "@/server/ride-links";

// One flight or train (update 7): its times, what happened, the ticket, and the vehicle at the other end.
export default signedIn(async function TicketPage({ params, user }: PageProps<"/tickets/[id]"> & { user: CurrentUser }) {
  await io();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const its = await programmeOfLeg(id);
  if (!(await maySee(user, its))) notFound();
  const now = new Date();
  const [t, l, people] = await Promise.all([getDictionary(), legPage(id, now), prisma.person.findMany({ where: { ...(await notTheMember(prisma)), active: true, deletedAt: null }, select: { id: true, name: true, role: true }, orderBy: [{ role: "asc" }, { name: "asc" }] })]);
  if (!l) notFound();
  const w = t.ticket;
  const long = byRailOrAir(l.mode);
  const mode = t.trip.modes[l.mode as "flight"] ?? l.mode;
  const name = `${mode}${l.carrier ? ` ${l.carrier}` : ""}`;
  const day = istDateKey(l.departsAt);
  const at = (d: Date) => clockWords(formatTime(d));
  const full = (d: Date) => (istDateKey(d) === day ? at(d) : `${dmy(istDateKey(d)).slice(0, 5)} ${at(d)}`);
  const off = l.state === "off";
  // Links only for what is still to come, and never for a private programme's journey.
  const ahead = long && !off && !(l.programme && l.programme.title === null);
  const [links, callable, along] = ahead
    ? await Promise.all([
        rideLinksOf(l, now),
        callablePeople(),
        prisma.tripPerson.findFirst({ where: { person: { active: true, phoneSealed: { not: null }, role: { not: "driver" } }, trip: { programme: { status: { in: ["planned", "attended"] }, startsAt: { gte: istDayRange(istDateKey(l.arrivesAt)).start, lt: istDayRange(istDateKey(l.arrivesAt)).end } } } }, orderBy: { createdAt: "asc" }, select: { personId: true } }),
      ])
    : [null, [], null];
  const r = l.ride;
  const homeCar = l.arrivesAt > now && !off && long && r.stored !== "no" && !r.driver ? (await carsAtHome([l.id], now)).get(l.id) : undefined;
  const toStation = ahead && l.departsAt > now ? await carToStation(l.id) : null;
  const filled = r.state !== "none" || !!r.vehicle || !!r.wait;
  const end = (place: string, when: Date, planned: Date | null) => (
    <div className="tk-end">
      <strong>{at(when)}</strong>
      <b>{place}</b>
      <small>{dmy(istDateKey(when))}</small>
      {planned && +planned !== +when ? <small className="tk-was">{fmt(w.wasAt, { time: full(planned) })}</small> : null}
    </div>
  );
  // The number is written out: it is what gets read to somebody on another phone.
  const contact = (label: string, who: string | null, phone: string | null, text?: string): ReactNode => {
    const wa = phone ? whatsappDigits(phone) : null;
    return who || phone ? (
      <div className="tk-who">
        <p>
          <small>{label}</small>
          <b>{who ?? phone}</b>
          {who && phone ? <span>{phone}</span> : null}
        </p>
        {phone ? (
          <div className="tk-btns">
            <CallLink phone={phone} label={fmt(w.call, { name: who ?? phone })}>
              {t.today.call}
            </CallLink>
            {wa ? (
              <WhatsAppLink to={wa} text={text}>
                WhatsApp
              </WhatsAppLink>
            ) : null}
          </div>
        ) : null}
      </div>
    ) : null;
  };
  const arrival = { what: name, place: l.toText, date: dmy(istDateKey(l.arrivesAt)), time: at(l.arrivesAt) };
  const ask = r.state === "asked" || r.state === "none" ? fmt(w.rideText, arrival) : undefined;

  return (
    <>
      <PageHeader title={name} leading={<BackLink href={l.programme ? `/programmes/${l.programme.id}/trip` : `/calendar/${day}`} label={t.common.back} />} />
      <div className="prog-page">
        <div className="prog-pad tk-page">
          <section className={`tk-card${off ? " is-off" : ""}`}>
            <div className="tk-top">
              <span className={`leg-tag is-${l.state}`}>{w.state[l.state]}</span>
              {off ? null : (
                <TicketSheet
                  key={l.version}
                  icon
                  label={w.edit}
                  ticket={{ id: l.id, version: l.version, mode: l.mode, from: l.fromText, to: l.toText, departs: toInputDateTime(l.departsAt), arrives: toInputDateTime(l.arrivesAt), carrier: l.carrier ?? "", ticket: l.ticket ?? "", note: l.note ?? "", hasFile: !!l.file }}
                />
              )}
            </div>
            <div className="tk-line">
              {end(l.fromText, l.departsAt, l.plannedDepartsAt)}
              <i aria-hidden="true">
                <Icon name={l.mode === "flight" || l.mode === "train" ? l.mode : "car"} />
              </i>
              {end(l.toText, l.arrivesAt, l.plannedArrivesAt)}
            </div>
            {l.boardedAt ? <p className="tk-said">{fmt(w.boardedAt, { time: full(l.boardedAt) })}</p> : null}
            {l.landedAt ? <p className="tk-said">{fmt(w.landedAt, { time: full(l.landedAt) })}</p> : null}
            {l.programme && !l.programme.live && !off ? <p className="trip-warn">{w.forNothing}</p> : null}
            {long || off ? (
              <TicketMarks key={`m${l.version}`} id={l.id} version={l.version} mode={l.mode} step={l.step} marked={!!(l.boardedAt || l.landedAt)} off={off} over={!!l.landedAt} departs={toInputDateTime(l.departsAt)} arrives={toInputDateTime(l.arrivesAt)} />
            ) : null}
          </section>

          {toStation ? (
            <section className="tk-card">
              <div className="tk-top">
                <h2>
                  {fmt(w.carTo[l.mode as "flight"], { place: l.fromText })} <span className={`leg-tag ride-${toStation.state}`}>{w.rideStates[toStation.state]}</span>
                </h2>
              </div>
              {contact(w.rideDriver, toStation.driver, toStation.phone)}
              {toStation.vehicle ? (
                <p className="tk-said">
                  <small>{w.rideVehicle}</small> {toStation.vehicle}
                </p>
              ) : null}
              {toStation.photo ? <CarPhoto id={toStation.legId} alt={t.people.vehiclePhoto} /> : null}
              {toStation.driver ? (
                <p className="tk-said">{w.rideWhole}</p>
              ) : (
                <Link href={`/tickets/${toStation.legId}#ride`} className="btn-big btn-sec">
                  {w.carToAdd}
                </Link>
              )}
            </section>
          ) : null}

          {long && !off ? (
            <section className="tk-card" id="ride">
              <div className="tk-top">
                <h2>
                  {fmt(w.rideIn, { place: l.toText })} <span className={`leg-tag ride-${homeCar ? "ready" : r.state}`}>{w.rideStates[homeCar ? "ready" : r.state]}</span>
                </h2>
                {filled ? <RideSheet key={l.version} {...rideProps(l, people)} filled /> : null}
              </div>
              {r.by ? (
                <p className="tk-said">
                  <small>{w.rideBy}</small> {w.rideWho[r.by]}
                </p>
              ) : null}
              {contact(w.rideDriver, r.driver, r.driverPhone)}
              {r.vehicle ? (
                <p className="tk-said">
                  <small>{w.rideVehicle}</small> {r.vehicle}
                </p>
              ) : null}
              {r.photo ? <CarPhoto id={l.id} alt={t.people.vehiclePhoto} /> : null}
              {r.wait ? (
                <p className="tk-said">
                  <small>{w.rideWait}</small> {r.wait}
                </p>
              ) : null}
              {r.driver || r.vehicle ? <p className="tk-said">{r.whole ? w.rideWhole : w.rideOnly}</p> : null}
              {homeCar ? <p className="tk-said">{fmt(w.homeCar, { who: homeCar })}</p> : null}
              {contact(w.rideArranger, r.arranger, r.arrangerPhone, ask)}
              {links?.sent ? <RideSent key={links.sent.id} id={links.sent.id} version={l.version} {...links.sent.answer} photo={links.sent.photo} /> : null}
              {filled ? null : <RideSheet key={l.version} {...rideProps(l, people)} filled={false} />}
              {links && l.arrivesAt > now && r.stored !== "no" && !r.driver && !homeCar ? <RideLinkRow legId={l.id} purpose="fill" open={links.fill?.id ?? null} to={(r.arrangerPhone && whatsappDigits(r.arrangerPhone)) || ""} text={fmt(t.rideLink.fillText, arrival)} people={[]} first="" /> : null}
              {links && r.driver && now.getTime() < l.arrivesAt.getTime() + 12 * 3_600_000 ? (
                <RideLinkRow legId={l.id} purpose="driver" open={links.driver?.id ?? null} to={(r.driverPhone && whatsappDigits(r.driverPhone)) || ""} text={fmt(t.rideLink.driverText, arrival)} people={callable.map((p) => ({ id: p.id, name: p.name }))} first={along?.personId ?? ""} />
              ) : null}
            </section>
          ) : null}

          {l.ticket || l.file || l.note ? (
            <section className="tk-card">
              {l.ticket ? (
                <p className="tk-said">
                  <small>{w.pnr}</small> <b className="leg-ticket">{l.ticket}</b>
                </p>
              ) : null}
              {l.note ? <p className="leg-note">{l.note}</p> : null}
              {l.file ? (
                <div className="tk-file">
                  <div className="tk-top">
                    <a href={`/api/files/${l.id}`} target="_blank" rel="noopener noreferrer" className="tk-open">
                      <Icon name="ticket" /> {w.fileOpen}
                    </a>
                    <TicketFileDrop id={l.id} version={l.version} about={l.file.name} />
                  </div>
                  {l.file.type === "application/pdf" ? <PdfPages src={`/api/files/${l.id}`} label={w.fileOpen} big={false} /> : <Image src={`/api/files/${l.id}`} alt={w.fileOpen} width={900} height={1200} unoptimized />}
                  <small>{w.fileHint}</small>
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="tk-links">
            {l.programme ? (
              <Link href={`/programmes/${l.programme.id}`} className="tk-link press">
                {fmt(w.toProgramme, { title: its!.title })}
              </Link>
            ) : (
              <p className="note">{w.alone}</p>
            )}
            <Link href={`/calendar/${day}`} className="tk-link press">
              {w.toDay}: {dmy(day)}
            </Link>
          </div>
          <TicketRemove id={l.id} version={l.version} about={`${name} · ${l.fromText} → ${l.toText}`} />
        </div>
      </div>
    </>
  );
});

function rideProps(l: NonNullable<Awaited<ReturnType<typeof legPage>>>, people: { id: string; name: string; role: string }[]) {
  const r = l.ride;
  return {
    id: l.id,
    version: l.version,
    place: l.toText,
    people: people.map((p) => ({ ...p, role: p.role as PersonRole })),
    // Somebody from the list: only their name goes to the form, never their phone.
    ride: { by: r.by, none: r.stored === "no", arranger: r.arranger ?? "", arrangerPhone: r.arrangerPhone ?? "", driverId: r.driverId ?? "", driver: r.driverId ? "" : (r.driver ?? ""), driverPhone: r.driverId ? "" : (r.driverPhone ?? ""), vehicle: r.vehicle ?? "", wait: r.wait ?? "", only: !r.whole && !!(r.driver || r.vehicle) },
  };
}
