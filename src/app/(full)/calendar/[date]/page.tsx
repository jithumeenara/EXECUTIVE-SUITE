import { io } from "next/cache";
import Link from "next/link";
import { Fragment } from "react";
import { WayLine } from "@/components/ui/way-line";
import { dayWays } from "@/server/day-ways";
import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { AddButton } from "@/components/ui/add-button";
import { NearWorks } from "@/components/near-works";
import { orNone, worksOfDay } from "@/server/on-the-way";
import { DelhiDay } from "@/components/delhi-day";
import { Icon } from "@/components/ui/icons";
import { Timeline, TimelineItem } from "@/components/ui/timeline";
import { getDictionary, getLocale } from "@/i18n/server";
import { clock12, clockWords, dayPart, dmy } from "@/i18n/format";
import { monthOf, weekday } from "@/lib/calendar";
import { addDaysKey, parseDateKey, todayKey } from "@/lib/time";
import { cardsOfDay } from "@/server/programmes";
import { WhereSlot } from "@/components/where-slot";
import { getMember } from "@/server/member";
import { StayRow } from "@/components/stay-row";
import { nightBefore } from "@/lib/stay-rules";
import { stayOf, stayProps } from "@/server/stays";
import { delhiDays } from "@/server/where";
import { showsDelhi } from "@/lib/term";
import { cardStatusText, placeLine } from "@/lib/card-words";

// The full-screen day (cal-04): back to the calendar, the day before and after, the day's line.
export default signedIn(async function DayPage({ params }: PageProps<"/calendar/[date]">) {
  await io();
  const { date } = await params;
  if (!parseDateKey(date)) notFound();
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const clock = (hhmm: string) => clockWords(hhmm, locale, { am: t.prog.am, pm: t.prog.pm, parts: t.dayPart });
  const w = t.calendar;
  const today = todayKey();
  const [ways, startStay, stay, cards, delhi, member, way] = await Promise.all([dayWays(date), stayOf(nightBefore(date)), stayOf(date), cardsOfDay(date, new Date()), delhiDays(date, date), getMember(), date >= today ? orNone(worksOfDay(date)) : null]);
  return (
    <>
      <header className="page-head day-head">
        <div className="head-row">
          <Link href={`/calendar?m=${monthOf(date)}`} className="head-btn head-back press" aria-label={w.toCalendar}>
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
        {member && showsDelhi(member.post) ? <DelhiDay date={date} mark={delhi.get(date) ?? null} /> : null}
        {startStay ? <StayRow key={`s${startStay.night}${startStay.version}`} stay={stayProps(startStay)} as="start" /> : null}
        {cards.length === 0 ? (
          <div className="empty">{w.noDay}</div>
        ) : (
          <Timeline>
            {cards.map((c) => (
              <Fragment key={c.id}>
              {c.stored === "planned" && c.status === "next" ? <WayLine t={t} way={ways.get(c.id)} clock={clock} /> : null}
              <TimelineItem
                href={`/programmes/${c.id}`}
                status={c.status}
                time={clock12(c.start)}
                part={t.dayPart[dayPart(c.start)]}
                title={c.kind === "private" ? t.prog.privateBusy : c.title}
                place={placeLine(t, c, clock)}
                statusText={cardStatusText(t, c)}
              />
              </Fragment>
            ))}
          </Timeline>
        )}
        {stay ? <StayRow key={`n${stay.night}${stay.version}`} stay={stayProps(stay)} as="stay" /> : null}
        {way?.works.length ? <NearWorks title={t.nearWorks.day} works={way.works} more={way.more} /> : null}
      </div>
      <AddButton href={`/programmes/new?date=${date}&back=/calendar/${date}`} label={t.common.addProgramme} />
    </>
  );
});
