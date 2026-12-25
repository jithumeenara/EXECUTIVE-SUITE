import { io } from "next/cache";
import Link from "next/link";
import { Fragment } from "react";
import { WayLine } from "@/components/ui/way-line";
import { dayLine } from "@/server/day-ways";
import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { AddButton } from "@/components/ui/add-button";
import { NearWorks } from "@/components/near-works";
import { orNone, worksOfDay } from "@/server/on-the-way";
import { visitedOn } from "@/server/visits";
import { prisma } from "@/lib/db";
import { DelhiContact } from "@/components/delhi-contact";
import { DelhiDay } from "@/components/delhi-day";
import { SpotIcon } from "@/components/where-now";
import { Icon } from "@/components/ui/icons";
import { Timeline, TimelineItem } from "@/components/ui/timeline";
import { getDictionary, getLocale } from "@/i18n/server";
import { clock12, clockWords, halfDay, dmy } from "@/i18n/format";
import { monthOf, weekday } from "@/lib/calendar";
import { addDaysKey, parseDateKey, todayKey } from "@/lib/time";
import { cardsOfDay } from "@/server/programmes";
import { WhereSlot } from "@/components/where-slot";
import { getMember } from "@/server/member";
import { StayRow } from "@/components/stay-row";
import { nightBefore } from "@/lib/stay-rules";
import { stayOf, stayProps } from "@/server/stays";
import { dayStates } from "@/server/where";
import { inDelhi } from "@/lib/day-states";
import { stateName } from "@/lib/state-names";
import { showsDelhi } from "@/lib/term";
import { clashWords } from "@/lib/clash-words";
import { cardStatusText, placeLine } from "@/lib/card-words";

// The full-screen day (cal-04): back to the calendar, the day before and after, the day's line.
export default signedIn(async function DayPage({ params }: PageProps<"/calendar/[date]">) {
  await io();
  const { date } = await params;
  if (!parseDateKey(date)) notFound();
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const clock = (hhmm: string) => clockWords(hhmm);
  const w = t.calendar;
  const today = todayKey();
  const [{ ways, clashes }, startStay, stay, cards, states, member, way] = await Promise.all([dayLine(date), stayOf(nightBefore(date)), stayOf(date), cardsOfDay(date, new Date()), dayStates(date, date), getMember(), date >= today ? orNone(visitedOn(prisma, date).then((v) => worksOfDay(date, undefined, v))) : null]);
  const state = states.get(date);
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
                {x === "PARL" ? t.where.inParliament : stateName(x, locale)}
              </span>
            ))}
          </p>
        ) : null}
        {member && showsDelhi(member.post) ? <DelhiDay date={date} mark={state?.parliament ? "hand" : null} /> : null}
        {inDelhi(state) ? <DelhiContact /> : null}
        {startStay ? <StayRow key={`s${startStay.night}${startStay.version}`} stay={stayProps(startStay)} as="start" /> : null}
        {cards.length === 0 ? (
          <div className="empty">{w.noDay}</div>
        ) : (
          <Timeline>
            {cards.map((c) => (
              <Fragment key={c.id}>
              {c.stored === "planned" && c.status === "next" ? <WayLine t={t} way={ways.get(c.id)} clock={clock} clash={clashWords(t, locale, clashes.get(c.id), cards)} /> : null}
              <TimelineItem
                href={`/programmes/${c.id}`}
                status={c.status}
                time={clock12(c.start)}
                part={halfDay(c.start)}
                title={c.kind === "private" ? t.prog.privateBusy : c.title}
                place={placeLine(t, c, clock)}
                statusText={cardStatusText(t, c)}
              />
              </Fragment>
            ))}
          </Timeline>
        )}
        {stay ? <StayRow key={`n${stay.night}${stay.version}`} stay={stayProps(stay)} as="stay" /> : null}
        {way?.works.length ? <NearWorks title={t.nearWorks.day} works={way.works} more={way.more} day={date} /> : null}
      </div>
      <AddButton href={`/programmes/new?date=${date}&back=/calendar/${date}`} label={t.common.addProgramme} />
    </>
  );
});
