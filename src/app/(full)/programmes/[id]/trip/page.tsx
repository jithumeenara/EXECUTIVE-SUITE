import { io } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { signedIn } from "@/components/page-boundary";
import { TicketSheet } from "@/components/ticket-forms";
import { Icon } from "@/components/ui/icons";
import { BackLink, PageHeader } from "@/components/ui/page";
import { clockWords, dmy, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { isUuid } from "@/lib/ids";
import { addDaysKey, formatTime, istDateKey } from "@/lib/time";
import { isLegMode } from "@/lib/trip-rules";
import { carsAtHome } from "@/server/day-cars";
import { legsOfProgrammes, type LegPage } from "@/server/journeys";
import type { CurrentUser } from "@/lib/authz";
import { maySee } from "@/server/private";
import { tripPage } from "@/server/trips";

// The flights and trains of a programme, the way there and the way back; for days in Parliament those of
// the whole stay stand together, so the way home of the last day is seen from the first one too.
export default signedIn(async function TripPage({ params, searchParams, user }: PageProps<"/programmes/[id]/trip"> & { user: CurrentUser }) {
  await io();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const p = await tripPage(id);
  if (!p || !(await maySee(user, p))) notFound();
  const now = new Date();
  const [t, legs] = await Promise.all([getDictionary(), legsOfProgrammes(p.visit ? p.visit.ids : [p.id], now)]);
  const w = t.ticket;
  const span = p.visit ?? { first: p, last: p, days: 1 };
  const from = istDateKey(span.first.startsAt);
  const until = istDateKey(span.last.startsAt);
  const middle = span.first.startsAt;
  // A way back leaves once the first day has begun; everything before it brings them there.
  const there = legs.filter((l) => l.departsAt <= middle);
  const back = legs.filter((l) => l.departsAt > middle);
  // The way back begins where the way there ended.
  const inbound = there.findLast((l) => !l.cancelledAt);
  const wanted = typeof sp.add === "string" && isLegMode(sp.add) ? sp.add : null;
  // Once there is a ticket the button goes: only a small line for a change on the way, until the journey is over.
  const more = (rows: typeof legs) => {
    const last = rows.findLast((l) => !l.cancelledAt);
    return last ? { more: w.moreLeg, start: { mode: last.mode, from: last.toText, to: "", day: istDateKey(last.arrivesAt) } } : null;
  };
  const thereMore = more(there);
  const backMore = more(back);
  const thereOver = !!thereMore && middle <= now;
  const backOver = !!backMore && back.findLast((l) => !l.cancelledAt)!.arrivesAt.getTime() + 6 * 3_600_000 <= now.getTime();
  const waiting = legs.filter((l) => (l.mode === "flight" || l.mode === "train") && !l.cancelledAt && l.arrivesAt > now && l.ride.stored !== "no" && !l.ride.driver);
  const homeCars = await carsAtHome(waiting.map((l) => l.id), now);
  const part = (title: string, rows: typeof legs, add: ReactNode) => (
    <section className="tk-part">
      <h2>{title}</h2>
      {rows.length ? (
        <ol className="leg-list">
          {rows.map((l) => (
            <li key={l.id}>
              {legCard(l)}
            </li>
          ))}
        </ol>
      ) : (
        <p className="note">{w.none}</p>
      )}
      {p.live ? add : null}
    </section>
  );
  const legCard = (l: LegPage) => {
    const day = istDateKey(l.departsAt);
    const at = (d: Date) => `${istDateKey(d) === day ? "" : `${dmy(istDateKey(d)).slice(0, 5)} `}${clockWords(formatTime(d))}`;
    const long = l.mode === "flight" || l.mode === "train";
    return (
      <Link href={`/tickets/${l.id}`} className={`leg-card press${l.state === "off" ? " is-off" : ""}`}>
        <span className="leg-top">
          <b>
            <Icon name={l.mode === "flight" || l.mode === "train" ? l.mode : "car"} /> {`${t.trip.modes[l.mode as "flight"] ?? l.mode}${l.carrier ? ` ${l.carrier}` : ""}`}
          </b>
          <small>{dmy(day)}</small>
        </span>
        <span className="leg-times">
          <span>
            {l.fromText} <b>{at(l.departsAt)}</b>
          </span>
          <span aria-hidden="true">→</span>
          <span>
            {l.toText} <b>{at(l.arrivesAt)}</b>
          </span>
        </span>
        <span className="leg-tags">
          <em className={`leg-tag is-${l.state}`}>{w.state[l.state]}</em>
          {long && l.state !== "off" && l.ride.state !== "no" && (l.state !== "landed" || l.ride.driver) ? (
            <em className={`leg-tag ride-${homeCars.has(l.id) ? "ready" : l.ride.state}`}>
              {homeCars.has(l.id) ? fmt(w.homeCar, { who: homeCars.get(l.id)! }) : `${fmt(w.rideIn, { place: l.toText })}: ${w.rideStates[l.ride.state]}`}
            </em>
          ) : null}
        </span>
      </Link>
    );
  };

  return (
    <>
      <PageHeader title={w.pageTitle} leading={<BackLink href={`/programmes/${p.id}?tab=travel`} label={t.trip.backToProgramme} />} />
      <div className="prog-page">
        <div className="prog-pad">
          <p className="leg-for">
            <b>{p.title}</b>
            <small>{p.visit && p.visit.days > 1 ? fmt(w.visit, { from: dmy(from).slice(0, 5), until: dmy(until), n: p.visit.days }) : dmy(istDateKey(p.startsAt))}</small>
          </p>
          {!p.live ? <p className="note">{t.trip.notLive}</p> : null}
          {part(w.there, there, thereOver ? null : <TicketSheet key={`t${there.length}`} programmeId={span.first.id} label={w.thereAdd} start={{ mode: wanted ?? "flight", from: "", to: "", day: p.visit ? addDaysKey(from, -1) : from }} opened={!!wanted && !there.length} {...thereMore} />)}
          {part(w.back, back, backOver ? null : <TicketSheet key={`b${back.length}`} programmeId={span.last.id} label={w.backAdd} start={{ mode: inbound?.mode ?? wanted ?? "flight", from: inbound?.toText ?? "", to: inbound?.fromText ?? "", day: until }} {...backMore} />)}
        </div>
      </div>
    </>
  );
});
