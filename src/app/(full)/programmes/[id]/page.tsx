import { io } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Arrow, Icon, IconTile } from "@/components/ui/icons";
import { PromiseRow } from "@/components/promise-row";
import { TodoWorkLink } from "@/components/todo-work";
import { PanelLink, Panels } from "@/components/ui/panels";
import { fromWords, sizeWords } from "@/lib/way-words";
import { NearWorks } from "@/components/near-works";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageHeader } from "@/components/ui/page";
import { StatusIcon, statusClass } from "@/components/ui/status";
import { getDictionary } from "@/i18n/server";
import { clockWords, dmy, fmt, minutesText } from "@/i18n/format";
import { formatBytes } from "@/lib/attachment-rules";
import { StayRow } from "@/components/stay-row";
import { WhoSees } from "@/components/who-sees";
import { stayOf, stayProps } from "@/server/stays";
import { CallLink, WhatsAppLink } from "@/components/ui/contact";
import { placeHref } from "@/lib/maps-link";
import { whatsappDigits } from "@/lib/tel";
import { isUuid } from "@/lib/ids";
import { formatDate, formatTime, toInputDateTime, todayKey } from "@/lib/time";
import { timeOn } from "@/lib/when-words";
import type { CurrentUser } from "@/lib/authz";
import { nameFor } from "@/server/hidden-admin";
import { getMember } from "@/server/member";
import { hides } from "@/lib/private";
import { eyesOf, seesIt, viewersOf } from "@/server/private";
import { programmeFull } from "@/server/programmes";
import { sessionViews } from "@/server/sessions";
import { SessionEdit } from "@/components/sitting";
import { houseOf } from "@/lib/term";
import { prisma } from "@/lib/db";
import { orNone, worksNearPlace } from "@/server/on-the-way";
import { tripView } from "@/server/trips";
import { carSheet } from "@/server/car-choices";
import { AlongTool, CarTool } from "@/components/car-tools";
import { carNames, carText } from "@/lib/car-words";
import { pauseWords } from "@/lib/way-words";
import { PdfThumb } from "@/components/pdf-view";
import { ticketLines, troubleText } from "@/lib/trip-troubles";
import { DeclineSheet, DeleteSheet, InviteAccept, MarkButtons, TodoAdd } from "../programme-parts";
import { TripCard, TripMark } from "../trip-parts";
import { DayMark, UnmarkedMark } from "@/components/ui/day-mark";
import { SaidMark } from "@/components/ui/clash-mark";
import { lateNote, oddNote, oddTrip } from "@/lib/day-note";
import { dayDelays } from "@/server/delays";
import { whenAsked } from "@/server/trip-marks";

/** From so many minutes by road, a train or flight is offered. */
const LONG_ROAD = 180;

type FileRow = { id: string; fileName: string; contentType: string; sizeBytes: number };

/** One programme (cal-05, cal-06): the invitation first, then the details, then what happened. */
export default signedIn(async function ProgrammePage({ params, searchParams, user }: PageProps<"/programmes/[id]"> & { user: CurrentUser }) {
  await io();
  const [{ id }, { tab, times }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const now = new Date();
  const eyes = await eyesOf(user.id);
  const p = await programmeFull(id, now, eyes);
  if (!p) notFound();
  const shown = await nameFor(user);
  const sees = p.kind === "private" ? await viewersOf(user, p.id) : null;
  const [stay, t, member, trip, near] = await Promise.all([p.onSchedule ? stayOf(p.date) : null, getDictionary(), getMember(), p.onSchedule ? tripView(p.id, now) : null, p.stored === "planned" && p.date >= todayKey() ? orNone(worksNearPlace(p)) : null]);
  // A day of the house: its whole session can be changed from here.
  const house = member ? houseOf(member.post) : null;
  const session = house && p.kind === house && p.onSchedule ? (await sessionViews(prisma, house, now)).find((s) => s.days.some((d) => d.date === p.date)) : undefined;
  const w = t.prog;
  const clock = (hhmm: string) => clockWords(hhmm);
  const picture = p.files.find((f) => f.contentType.startsWith("image/"));
  // Without a picture, the first PDF is the letter: a small first-page picture under the title.
  const letterPdf = picture ? undefined : p.files.find((f) => f.contentType === "application/pdf");
  const others = p.files.filter((f) => f !== picture && f !== letterPdf);
  const open = (f: FileRow) => `/programmes/${p.id}/letter?f=${f.id}`;
  const fileCard = (f: FileRow, name: string) => {
    const isPdf = f.contentType === "application/pdf";
    return (
      <Link key={f.id} href={open(f)} className="file-card press" aria-label={fmt(w.fileOpen, { name })}>
        {isPdf ? (
          <PdfThumb src={`/api/files/${f.id}`} label={name} />
        ) : (
          <span className="pdf-thumb is-ok">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private file served after sign-in */}
            <img src={`/api/files/${f.id}`} alt="" />
          </span>
        )}
        <span className="file-card-text">
          <b>{name}</b>
          <small>{isPdf ? fmt(w.pdf, { size: formatBytes(f.sizeBytes) }) : formatBytes(f.sizeBytes)}</small>
          <small className="file-card-open">{w.tapToOpen}</small>
        </span>
      </Link>
    );
  };
  const directions = placeHref(p);
  const wa = p.contactPhone ? whatsappDigits(p.contactPhone) : null;
  const pill =
    p.invitation === "open"
      ? { cls: "st-next", label: w.invitation, icon: null }
      : p.invitation === "declined"
        ? { cls: "st-no", label: w.declined, icon: "no" as const }
        : { cls: statusClass(p.status), label: p.stored === "missed" ? t.statusShort.notAttended : p.stored === "cancelled" ? w.cancelled : t.status[p.status], icon: p.status };
  const tw = t.trip;
  const at = (d: Date) => timeOn(d, p.date);
  const travel = trip
    ? (() => {
        const size = sizeWords(t, trip);
        const from = trip.fromTitle || trip.fromPrivate ? fromWords(t, "programme", trip.fromTitle) : trip.startBase ? fromWords(t, trip.startBase.kind, trip.startBase.label || null) : trip.fromPlace ? fromWords(t, "place", trip.fromPlace) : trip.start ? fromWords(t, trip.start.kind, trip.start.name) : null;
        const head = trip.departedAt && trip.arrivedAt ? fmt(tw.leftArrived, { a: at(trip.departedAt), b: at(trip.arrivedAt) }) : trip.arrivedAt ? fmt(tw.arrivedAt, { time: at(trip.arrivedAt) }) : trip.departedAt ? fmt(tw.leftAt, { time: at(trip.departedAt) }) : trip.leaveBy ? fmt(tw.leaveAt, { time: at(trip.leaveBy) }) : trip.far ? tw.far : null;
        const card = carText(t, trip.car);
        const there = trip.car.there && carNames(trip.car.there);
        const along = trip.people.length ? trip.people.map((x) => x.name).join(", ") : tw.nobody;
        return { size, from, head, card: there ? `${card}. ${fmt(t.car.there, { who: there })}` : card, along, pause: pauseWords(t, trip.pause), short: trip.short > 0 ? fmt(t.pause.short, { time: minutesText(trip.short, tw) }) : null };
      })()
    : null;
  // Whoever drives to a private one is told where only when they are chosen.
  const driver = sees ? (trip?.driver ?? null) : null;
  const driverSees = driver ? await seesIt(prisma, p.id, { userId: null, personId: driver.id }) : true;
  const busy = (trip?.driverBusy ?? []).filter((x) => !hides(eyes, x));
  const car = trip ? await carSheet({ programmeId: p.id }, now) : null;
  const delay = trip ? (await dayDelays(p.date, now)).get(p.id) : undefined;
  const odd = trip ? oddTrip({ ...trip, legs: trip.legs.length > 0 }) : null;
  // Nobody marked it and its time is over: said on top. Without a way there is nothing to leave for.
  const unmarked = trip?.markable && trip.step && !trip.overAt && p.stored === "planned" ? await whenAsked(p.id, trip.minutes === 0 ? "arrived" : trip.step) : null;
  // Once they are there (or it is over) the time section tells what happened, never "be there at".
  const wentBy = !!trip?.arrivedAt || !!trip?.overAt || p.stored !== "planned";
  const happened = [
    [w.wasDue, wentBy && p.reach ? clock(p.reach) : null],
    [w.cameAt, trip?.arrivedAt ? at(trip.arrivedAt) : null],
    [w.wentAt, trip?.overAt ? at(trip.overAt) : null],
  ].filter((x): x is [string, string] => !!x[1]);
  const back = p.onSchedule ? `/calendar/${p.date}` : "/programmes?f=invitations";

  const nearHere = near?.works.length ? <NearWorks title={t.nearWorks.here} works={near.works} more={near.more} /> : null;
  const details = (
    <>
          <div className="inf inf-first inf-ic">
            <IconTile name="clock" tone="blue" />
            <div>
            <small>{w.start}</small>
            <b>{p.until ? `${clock(p.start)} – ${clock(p.until)}` : clock(p.start)}</b>
            {p.quiet ? <p className="note">{t.where.quiet}</p> : null}
            {p.said ? <SaidMark id={p.id} label={fmt(t.gapMark.saidHere, { time: minutesText(p.said.minutes, tw) })} say={fmt(t.gapMark.saidSay, { a: p.title, there: minutesText(p.said.minutes, tw), time: at(p.said.until) })} /> : null}
            {p.reach && !wentBy ? <p className="prog-reach">{fmt(w.reachAt, { time: clock(p.reach) })}</p> : null}
            {happened.length ? (
              <dl className="prog-times">
                {happened.map(([word, time]) => (
                  <div key={word}>
                    <dt>{word}</dt>
                    <dd>{time}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            </div>
          </div>
          {session && house ? <SessionEdit key={session.digest} house={house} days={session.days} digest={session.digest} /> : null}
          {trip && travel ? (
            <PanelLink to="travel" className="inf inf-ic inf-go">
              <IconTile name="car" tone="violet" />
              <span>
                <small>{tw.title}</small>
                <b>{travel.head ?? travel.size ?? tw.wayUnknown}</b>
                <small>{[travel.from, travel.head ? travel.size : null, trip.car.driver].filter(Boolean).join(" · ")}</small>
              </span>
              <Arrow />
            </PanelLink>
          ) : null}
          {p.movedFrom ? (
            <div className="inf">
              <Link href={`/programmes/${p.movedFrom.id}`} className="inline-link">
                {fmt(w.postponedFrom, { date: dmy(p.movedFrom.date) })}
              </Link>
            </div>
          ) : null}
          {p.movedTo && p.movedToId ? (
            <div className="inf">
              <Link href={`/programmes/${p.movedToId}`} className="btn-big btn-sec">
                {fmt(w.postponedTo, { date: dmy(p.movedTo) })} · {w.openNew}
              </Link>
            </div>
          ) : null}

          <div className="inf inf-ic">
            <IconTile name="map" tone="red" />
            <div>
            <small>{w.place}</small>
            <b>{p.place ?? w.notGiven}</b>
            {directions ? (
              <a className="btn-big btn-sec inf-btn" href={directions} target="_blank" rel="noopener noreferrer">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 21s7-6 7-12a7 7 0 10-14 0c0 6 7 12 7 12zM12 11.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5" />
                </svg>
                {w.directions}
              </a>
            ) : null}
            </div>
          </div>

          <div className="inf inf-ic">
            <IconTile name="phone" tone="green" />
            <div>
            <small>{w.contactName}</small>
            <b>{p.contactName ?? w.notGiven}</b>
            {p.contactPhone ? (
              <div className={wa ? "inf-btns has-wa" : "inf-btns"}>
                <CallLink phone={p.contactPhone} className="btn-big inf-btn">
                  {p.contactPhone}
                </CallLink>
                {wa ? (
                  <WhatsAppLink to={wa}>{w.whatsapp}</WhatsAppLink>
                ) : null}
              </div>
            ) : null}
            </div>
          </div>

          {p.description ? (
            <div className="inf">
              <small>{w.description}</small>
              <p className="prog-desc">{p.description}</p>
            </div>
          ) : null}

          {others.length ? (
            <div className="inf">
              <small>{picture || letterPdf ? w.moreFiles : w.letter}</small>
              <div className="file-cards">{others.map((f) => fileCard(f, f.fileName))}</div>
            </div>
          ) : null}

          {p.onSchedule ? (
            <div className="inf">
              <small className="inf-gap">{w.whatHappened}</small>
              <MarkButtons id={p.id} version={p.version} stored={p.stored} date={p.date} there={p.there} />
            </div>
          ) : null}

          {p.last ? <Link href={`/programmes/${p.id}/history`} className="prog-history press"><Icon name="history" /><span>{fmt(p.last.name ? w.history : w.historyApp, { name: shown(p.last.byId, p.last.name) ?? "", when: `${formatDate(p.last.at)}, ${formatTime(p.last.at)}` })}</span><Arrow /></Link> : null}
          {trip ? null : nearHere}
    </>
  );
  const way = (
    <>
          {trip && travel ? (
            <div className="inf trip">
              <small>{tw.title}</small>
              {travel.head ? <b>{travel.head}</b> : null}
              {trip.overAt ? <p className="trip-sub">{fmt(tw.overAt, { time: at(trip.overAt) })}</p> : null}
              {trip.legs.length ? (
                <ul className="trip-legs">
                  {trip.legs.map((l) => (
                    <li key={l.id}>
                      <Link href={`/tickets/${l.id}`} className="press">
                        <b>{fmt(tw.legLine, { mode: tw.modes[l.mode as keyof typeof tw.modes] ?? l.mode, carrier: l.carrier ?? "" }).trim()}</b>
                        <span>{fmt(tw.legTimes, { from: l.fromText, a: at(l.departsAt), to: l.toText, b: at(l.arrivesAt) })}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              {travel.pause ? <p className="trip-sub">{travel.pause}</p> : null}
              {travel.short ? <p className="trip-warn is-red">{travel.short}</p> : null}
              {trip.legsLate ? <p className="trip-warn is-red">{fmt(tw.arrivesLate, { time: at(trip.legsLate) })}</p> : null}
              {!trip.arrivedAt && (trip.gap === "conflict" || trip.gap === "tight") ? (
                <p className={`trip-warn ${trip.gap === "conflict" ? "is-red" : ""}`}>{fmt(trip.gap === "conflict" ? tw.clash : tw.tight, { title: trip.fromTitle ?? tw.privateOne })}</p>
              ) : null}
              {!delay && trip.lateMinutes > 0 && !trip.arrivedAt ? <p className="trip-warn">{fmt(tw.late, { time: minutesText(trip.lateMinutes, tw) })}</p> : null}
              {trip.driver && busy.length ? <p className="trip-warn is-red">{fmt(tw.busy, { driver: trip.driver.name, title: busy.map((x) => x.title).join(", ") })}</p> : null}
              {trip.troubles.map((x) => (
                <p key={`${x.why}${x.name}${x.paper?.kind ?? ""}${x.paper?.label ?? ""}`} className="trip-warn is-red">
                  {troubleText(t, x)}
                </p>
              ))}
              <TripCard
                programmeId={p.id}
                version={trip.version}
                first={trip.first}
                ownKm={trip.ownKm}
                ownMinutes={trip.ownMinutes}
                fromPlace={trip.fromPlace}
                stay={trip.start ? (trip.start.name ?? t.stay.kinds[trip.start.kind]) : null}
                stayBase={trip.start?.baseId ?? null}
                start={trip.startChoice}
                bases={trip.bases}
                head={travel.size ?? (trip.fromPrivate || trip.legs.length ? tw.ownFold : tw.unknown)}
                sub={travel.from ?? ""}
              />
              {!trip.legs.length && trip.minutes !== null && trip.minutes >= LONG_ROAD ? <p className="trip-sub">{fmt(t.ticket.longRoad, { time: minutesText(trip.minutes, tw) })}</p> : null}
              {trip.legs.length ? (
                <Link href={`/programmes/${p.id}/trip`} className="trip-long press">
                  <span>{tw.longOpen}</span>
                  <Arrow />
                </Link>
              ) : (
                <div className="how-go" role="group" aria-label={t.ticket.how3}>
                  <small>{t.ticket.how3}</small>
                  <span className="is-on">
                    <Icon name="car" /> {t.ticket.byCar}
                  </span>
                  <Link href={`/programmes/${p.id}/trip?add=train`} className="press">
                    <Icon name="train" /> {tw.modes.train}
                  </Link>
                  <Link href={`/programmes/${p.id}/trip?add=flight`} className="press">
                    <Icon name="flight" /> {tw.modes.flight}
                  </Link>
                </div>
              )}
              {trip.markable ? (
                <TripMark
                  key={`${trip.version}${trip.overAt?.getTime() ?? ""}`}
                  programmeId={p.id}
                  version={trip.version}
                  step={trip.step}
                  leftAt={trip.departedAt ? at(trip.departedAt) : null}
                  begun={trip.begun}
                  times={{ left: hhmm(trip.departedAt), arrived: hhmm(trip.arrivedAt), over: hhmm(trip.overAt) }}
                  open={times === "1"}
                  undo={trip.arrivedAt ? "arrived" : trip.departedAt ? "left" : null}
                />
              ) : null}
            </div>
          ) : null}

          {stay ? (
            <div className="inf">
              <StayRow key={`${stay.night}${stay.version}`} stay={stayProps(stay)} as="stay" />
            </div>
          ) : null}

          {nearHere}

    </>
  );
  const promises = (
    <>
          <div className="inf">
            <small>{w.promises}</small>
            {p.todos.length ? (
              <ul className="todo-list">
                {p.todos.map((d) => (
                  <li key={d.id}>
                    <PromiseRow key={String(d.done)} promise={d} due={d.dueOn ? dmy(d.dueOn).slice(0, 5) : null} late={!!d.dueOn && d.dueOn < todayKey()} hasWork={!!d.work} />
                    {d.work ? <TodoWorkLink t={t} work={d.work} /> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <TodoAdd programmeId={p.id} />
          </div>

    </>
  );

  return (
    <>
      <PageHeader
        title={dmy(p.date)}
        leading={<BackLink href={back} label={t.common.back} />}
        trailing={
          <>
            <Link href={`/programmes/${p.id}/edit`} className="icon-btn press" aria-label={w.editLink} title={w.editLink}>
              <Icon name="edit" />
            </Link>
            <DeleteSheet id={p.id} version={p.version} title={p.title} promises={p.todos.length > 0} secret={p.kind === "private"} tickets={ticketLines(trip?.legs ?? [], t)} />
          </>
        }
      />
      <div className="prog-page">
        {picture ? (
          <Link href={open(picture)} className="prog-letter" aria-label={w.letterOpen}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a private file served after sign-in, not an optimisable asset */}
            <img src={`/api/files/${picture.id}`} alt={fmt(w.letterPicture, { title: p.title })} />
          </Link>
        ) : null}
        <div className="prog-pad">
          <h1 className="prog-title">{p.title}</h1>
          <div className="prog-state">
            <span className={`pill ${pill.cls}`}>
              {pill.icon ? <StatusIcon status={pill.icon} /> : null}
              {pill.label}
            </span>
            {unmarked ? <UnmarkedMark key={unmarked.step} when={unmarked} programmeId={p.id} /> : null}
            {delay ? <DayMark note={lateNote(t, p.id, delay)} title={p.title} /> : null}
            {odd ? <DayMark note={oddNote(t, p.id, odd)} title={p.title} /> : null}
          </div>
          {sees ? <WhoSees programmeId={p.id} data={sees} /> : null}
          {sees && driver && !driverSees ? <p className="note">{fmt(tw.driverUnseen, { driver: driver.name })}</p> : null}
          {trip && travel && car ? (
            <div className="car-chips">
              <CarTool data={car} text={travel.card} />
              <AlongTool data={{ programmeId: p.id, people: trip.people.map((x) => x.id), choices: trip.choices, later: trip.laterToday }} text={travel.along} />
            </div>
          ) : null}
          {letterPdf ? <div className="prog-letter-pdf">{fileCard(letterPdf, w.letter)}</div> : null}

          {p.invitation === "open" ? (
            <div className="prog-invite tint-card st-next">
              <p className="prog-invite-from">{fmt(w.inviteFrom, { who: p.invitedBy ?? w.notGiven })}</p>
              {p.clashes.map((c, i) => (
                <p key={i} className="prog-invite-clash">
                  {fmt(w.inviteClash, { title: c ?? t.prog.privateBusy })}
                </p>
              ))}
              <div className="prog-invite-actions">
                <InviteAccept id={p.id} version={p.version} />
                <DeclineSheet
                  id={p.id}
                  version={p.version}
                  text={fmt(w.declineText, { who: p.invitedBy ?? "", member: member?.name ?? w.theMember, title: p.title, date: dmy(p.date) })}
                  wa={wa}
                />
              </div>
            </div>
          ) : null}
          {p.invitation === "declined" && p.declineReply ? (
            <div className="inf">
              <small>{w.replyLabel}</small>
              <p className="prog-reply">{p.declineReply}</p>
            </div>
          ) : null}

          <Panels
            label={w.tabsLabel}
            first={typeof tab === "string" ? tab : undefined}
            panels={[
              { key: "details", label: w.tabDetails, content: details },
              ...(trip && travel ? [{ key: "travel", label: tw.title, content: way }] : []),
              { key: "promises", label: w.tabPromises, count: p.todos.filter((d) => !d.done).length, content: promises },
            ]}
          />
        </div>
      </div>
    </>
  );
});

const hhmm = (d: Date | null) => (d ? toInputDateTime(d).slice(11, 16) : "");
