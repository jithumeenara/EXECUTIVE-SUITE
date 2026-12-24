import { io } from "next/cache";
import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageHeader } from "@/components/ui/page";
import { clockWords, dmy, fmt } from "@/i18n/format";
import { getDictionary, getLocale } from "@/i18n/server";
import { telDigits } from "@/lib/field-crypto";
import { isUuid } from "@/lib/ids";
import { formatTime, istDateKey, toInputDateTime } from "@/lib/time";
import { tripPage } from "@/server/trips";
import { LegSheet } from "./leg-parts";

// The one trip page (PAGES.md: /travel/[id] kept), opened from the programme's travel: flight,
// train, car or bus legs with times, the flight or train number, the ticket (kept locked, shown
// only here) and who picks the member up there.
export default signedIn(async function TripPage({ params }: PageProps<"/programmes/[id]/trip">) {
  await io();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const p = await tripPage(id);
  if (!p) notFound();
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const w = t.trip;
  const day = istDateKey(p.startsAt);
  // A time on the programme's own day shows the time only; another day shows the date too.
  const when = (d: Date) => {
    const time = clockWords(formatTime(d), locale, { am: t.prog.am, pm: t.prog.pm, parts: t.dayPart });
    return istDateKey(d) === day ? time : `${dmy(istDateKey(d)).slice(0, 5)} ${time}`;
  };

  return (
    <>
      <PageHeader title={w.pageTitle} leading={<BackLink href={`/programmes/${p.id}`} label={w.backToProgramme} />} />
      <div className="prog-page">
        <div className="prog-pad">
          <p className="leg-for">
            <b>{p.title}</b>
            <small>{dmy(day)}</small>
          </p>
          {!p.live ? <p className="note">{w.notLive}</p> : null}
          {p.legs.length === 0 ? <p className="note leg-none">{w.legsNone}</p> : null}
          <ol className="leg-list">
            {p.legs.map((l) => (
              <li key={l.id} className="leg-card">
                <div className="leg-top">
                  <b>{fmt(w.legLine, { mode: w.modes[l.mode as keyof typeof w.modes] ?? l.mode, carrier: l.carrier ?? "" }).trim()}</b>
                  {p.live ? (
                    <LegSheet
                      programmeId={p.id}
                      version={p.version}
                      day={day}
                      people={p.people}
                      leg={{
                        id: l.id,
                        mode: l.mode,
                        fromText: l.fromText,
                        toText: l.toText,
                        departs: toInputDateTime(l.departsAt),
                        arrives: toInputDateTime(l.arrivesAt),
                        carrier: l.carrier,
                        ticket: l.ticket,
                        pickupPersonId: l.pickupPersonId,
                        pickupName: l.pickupName,
                        // A person from the list: the form shows their name only, so their phone is not sent.
                        pickupPhone: l.pickupPersonId ? null : l.pickupPhone,
                        note: l.note,
                      }}
                    />
                  ) : null}
                </div>
                <p className="leg-times">
                  <span>
                    {l.fromText} <b>{when(l.departsAt)}</b>
                  </span>
                  <span aria-hidden="true">→</span>
                  <span>
                    {l.toText} <b>{when(l.arrivesAt)}</b>
                  </span>
                </p>
                {l.ticket ? (
                  <p className="leg-more">
                    <small>{w.ticket}</small> <b className="leg-ticket">{l.ticket}</b>
                  </p>
                ) : null}
                {l.pickupName ? (
                  <div className="leg-more">
                    <small>{w.pickup}</small> <b>{l.pickupName}</b>
                    {l.pickupPhone ? (
                      <a className="btn-big btn-sec inf-btn" href={`tel:${telDigits(l.pickupPhone)}`} aria-label={fmt(w.call, { name: l.pickupName })}>
                        <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M5 4h4l2 5-3 2a12 12 0 005 5l2-3 5 2v4a2 2 0 01-2 2A17 17 0 013 6a2 2 0 012-2z" />
                        </svg>
                        {l.pickupPhone}
                      </a>
                    ) : null}
                  </div>
                ) : null}
                {l.note ? <p className="leg-note">{l.note}</p> : null}
              </li>
            ))}
          </ol>
          {p.live ? <LegSheet programmeId={p.id} version={p.version} day={day} people={p.people} /> : null}
        </div>
      </div>
    </>
  );
});
