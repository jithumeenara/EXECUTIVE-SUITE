import { io } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { AddButton } from "@/components/ui/add-button";
import { NearWorks } from "@/components/near-works";
import { orNone, worksOfDay } from "@/server/on-the-way";
import { DelhiDay } from "@/components/delhi-day";
import { Icon } from "@/components/ui/icons";
import { Timeline, TimelineItem } from "@/components/ui/timeline";
import { getDictionary } from "@/i18n/server";
import { clock12, dayPart, dmy } from "@/i18n/format";
import { monthOf, weekday } from "@/lib/calendar";
import { addDaysKey, parseDateKey, todayKey } from "@/lib/time";
import { cardsOfDay } from "@/server/programmes";
import { WhereSlot } from "@/components/where-slot";
import { getMember } from "@/server/member";
import { delhiDays } from "@/server/where";
import { showsDelhi } from "@/lib/term";
import { cardStatusText } from "@/lib/card-words";

// The full-screen day (cal-04): back to the calendar, the day before and after, the day's line.
export default signedIn(async function DayPage({ params }: PageProps<"/calendar/[date]">) {
  await io();
  const { date } = await params;
  if (!parseDateKey(date)) notFound();
  const t = await getDictionary();
  const w = t.calendar;
  const today = todayKey();
  const [cards, delhi, member, way] = await Promise.all([cardsOfDay(date, new Date()), delhiDays(date, date), getMember(), date >= today ? orNone(worksOfDay(date)) : null]);
  return (
    <>
      <header className="page-head day-head">
        <div className="head-row">
          <Link href={`/calendar?m=${monthOf(date)}`} className="head-btn head-back press" aria-label={w.toCalendar}>
            <Icon name="back" />
          </Link>
          <Link href={`/calendar/${addDaysKey(date, -1)}`} className="head-btn press" aria-label={w.prevDay}>
            <Icon name="prev" />
          </Link>
          <h1 className="day-title" aria-live="polite">
            <b>{dmy(date)}</b>
            <span>
              {t.days[weekday(date)]}
              {date === today ? ` · ${w.today}` : ""}
            </span>
          </h1>
          <Link href={`/calendar/${addDaysKey(date, 1)}`} className="head-btn press" aria-label={w.nextDay}>
            <Icon name="next" />
          </Link>
          <WhereSlot />
        </div>
      </header>
      <div className="page-body day-body">
        {member && showsDelhi(member.post) ? <DelhiDay date={date} mark={delhi.get(date) ?? null} /> : null}
        {cards.length === 0 ? (
          <div className="empty">{w.noDay}</div>
        ) : (
          <Timeline>
            {cards.map((c) => (
              <TimelineItem
                key={c.id}
                href={`/programmes/${c.id}`}
                status={c.status}
                time={clock12(c.start)}
                part={t.dayPart[dayPart(c.start)]}
                title={c.kind === "private" ? t.prog.privateBusy : c.title}
                place={c.kind === "private" ? "" : (c.place ?? "")}
                statusText={cardStatusText(t, c)}
              />
            ))}
          </Timeline>
        )}
        {way?.works.length ? <NearWorks title={t.nearWorks.day} works={way.works} more={way.more} /> : null}
      </div>
      <AddButton href={`/programmes/new?date=${date}&back=/calendar/${date}`} label={t.common.addProgramme} />
    </>
  );
});
