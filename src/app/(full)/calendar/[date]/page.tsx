import { io } from "next/cache";
import Link from "next/link";
import { Fragment } from "react";
import { LegRow, inOrder } from "@/components/leg-row";
import { WayLine } from "@/components/ui/way-line";
import { DayMark } from "@/components/ui/day-mark";
import type { CurrentUser } from "@/lib/authz";
import { dayLineNow } from "@/server/delays";
import { isMine } from "@/server/with-them";
import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { AddButton } from "@/components/ui/add-button";
import { NearWorks } from "@/components/near-works";
import { orNone, worksOfDay } from "@/server/on-the-way";
import { visitedOn } from "@/server/visits";
import { prisma } from "@/lib/db";
import { DelhiContact } from "@/components/delhi-contact";
import { ParliamentMark, SessionEdit, SittingAdd } from "@/components/sitting";
import { SpotIcon } from "@/components/where-now";
import { Icon } from "@/components/ui/icons";
import { Timeline, TimelineItem } from "@/components/ui/timeline";
import { getDictionary, getLocale } from "@/i18n/server";
import { clock12, clockWords, halfDay, dmy } from "@/i18n/format";
import { monthOf, weekday } from "@/lib/calendar";
import { addDaysKey, parseDateKey, todayKey } from "@/lib/time";
import { legsOfDay } from "@/server/journeys";
import { cardsOfDay } from "@/server/programmes";
import { WhereSlot } from "@/components/where-slot";
import { getMember } from "@/server/member";
import { AlongTool, CarTool } from "@/components/car-tools";
import { carChanges } from "@/lib/car-words";
import { carSheet } from "@/server/car-choices";
import { crewOfDay } from "@/server/day-crew";
import { noLunch } from "@/server/lunch";
import { alongSheet } from "@/server/trips";
import { StayRow } from "@/components/stay-row";
import { nightBefore } from "@/lib/stay-rules";
import { stayOf, stayProps } from "@/server/stays";
import { dayStates } from "@/server/where";
import { inDelhi } from "@/lib/day-states";
import { stateName } from "@/lib/state-names";
import { houseOf } from "@/lib/term";
import { sessionViews } from "@/server/sessions";
import { clashWords } from "@/lib/clash-words";
import { cardHref, cardStatusText, cardTitle, holds, placeLine } from "@/lib/card-words";
import { eyesOf } from "@/server/private";

// The full-screen day (cal-04): back to the calendar, the day before and after, the day's line.
export default signedIn(async function DayPage({ params, user }: PageProps<"/calendar/[date]"> & { user: CurrentUser }) {
  await io();
  const { date } = await params;
  if (!parseDateKey(date)) notFound();
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const clock = (hhmm: string) => clockWords(hhmm);
  const w = t.calendar;
  const today = todayKey();
  const [{ ways, clashes, notes, mine, onWay }, startStay, stay, cards, states, member, way, legs] = await Promise.all([getDictionary().then((d) => dayLineNow(date, new Date(), d, user.id)), stayOf(nightBefore(date)), stayOf(date), eyesOf(user.id).then((eyes) => cardsOfDay(date, new Date(), eyes)), dayStates(date, date), getMember(), date >= today ? orNone(visitedOn(prisma, date).then((v) => worksOfDay(date, undefined, v))) : null, legsOfDay(date, new Date())]);
  const now = new Date();
  const ahead = date >= today;
  const [car, crew, hungry] = await Promise.all([ahead ? carSheet({ day: date }, now) : null, crewOfDay(date, now), noLunch(date, ways, now)]);
  const along = ahead && crew && !crew.over ? await alongSheet(crew.programmeId, date) : null;
  const changes = carChanges(t, crew?.cars ?? []);
  const state = states.get(date);
  const house = member ? houseOf(member.post) : null;
  const session = date >= today ? (await sessionViews(prisma, house)).find((s) => s.days.some((d) => d.date === date)) : undefined;
  return (
    <>
      <header className="page-head day-head">
        <div className="head-row">
          <Link href={`/calendar?m=${monthOf(date)}&d=${date}`} className="head-btn head-back press" aria-label={w.toCalendar}>
            <Icon name="back" />
          </Link>
          <Link href={`/calendar/${addDaysKey(date, -1)}`} className="head-btn press" aria-label={w.prevDay} data-swipe-prev>
            <Icon name="prev" />
          </Link>
          <h1 className="day-title" aria-live="polite">
            <b>{dmy(date)}</b>
            <span>
              {t.days[weekday(date)]}
              {date === today ? ` · ${w.today}` : ""}
            </span>
          </h1>
          <Link href={`/calendar/${addDaysKey(date, 1)}`} className="head-btn press" aria-label={w.nextDay} data-swipe-next>
            <Icon name="next" />
          </Link>
          <WhereSlot />
        </div>
      </header>
      <div className="page-body day-body">
        {state ? (
          <p className="day-where">
            {state.spots.map((x) => (
              <span key={x}>
                <SpotIcon spot={x} />
                {x === "PARL" ? t.where.inParliament : x === "ASM" ? t.prog.kinds.assembly : stateName(x, locale)}
              </span>
            ))}
          </p>
        ) : null}
        {state?.parliament ? <ParliamentMark date={date} /> : house && !state?.spots.includes(house === "assembly" ? "ASM" : "PARL") ? <SittingAdd house={house} date={date} /> : null}
        {session && house ? <SessionEdit key={session.digest} house={house} days={session.days} digest={session.digest} /> : null}
        {inDelhi(state) ? <DelhiContact /> : null}
        {startStay ? <StayRow key={`s${startStay.night}${startStay.version}`} stay={stayProps(startStay)} as="start" tools={car ? <><CarTool data={car} />{along ? <AlongTool data={along} /> : null}</> : null} /> : null}
        {hungry ? <p className="note day-lunch"><Icon name="cup" />{t.pause.noLunch}</p> : null}
        {cards.length === 0 && legs.length === 0 ? (
          <div className="empty">{w.noDay}</div>
        ) : (
          <Timeline live={date === today}>
            {inOrder(cards, legs, date).map((x) => {
              if ("leg" in x) return <LegRow key={x.leg.id} t={t} leg={x.leg} day={date} />;
              const c = x.card;
              return (
              <Fragment key={c.id}>
              {c.stored === "planned" && (c.status === "next" || c.status === "now") ? <WayLine t={t} way={ways.get(c.id)} to={c.id} day={date} card={c} car={changes.get(c.id)} tool={ahead} mine={isMine(mine, c.id)} onWay={onWay?.to === c.id ? onWay : null} clash={clashWords(t, locale, clashes.get(c.id), cards)} /> : null}
              <TimelineItem
                href={cardHref(c)}
                status={c.status}
                span={date === today && holds(c) ? c.span : undefined}
                time={clock12(c.start)}
                part={halfDay(c.start)}
                title={cardTitle(t, c)}
                place={placeLine(t, c, clock)}
                statusText={cardStatusText(t, c)}
                mark={!c.hidden && notes.has(c.id) ? <DayMark note={notes.get(c.id)!} title={cardTitle(t, c)} /> : null}
              />
              </Fragment>
              );
            })}
          </Timeline>
        )}
        {stay ? <StayRow key={`n${stay.night}${stay.version}`} stay={stayProps(stay)} as="stay" /> : null}
        {way?.works.length ? <NearWorks title={t.nearWorks.day} works={way.works} more={way.more} day={date} /> : null}
      </div>
      <AddButton href={`/programmes/new?date=${date}&back=/calendar/${date}`} label={t.common.addProgramme} />
    </>
  );
});
