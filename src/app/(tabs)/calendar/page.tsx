import { Fragment } from "react";
import { prisma } from "@/lib/db";
import { WayLine } from "@/components/ui/way-line";
import { clashesOfDays } from "@/server/programme-plan";
import { io } from "next/cache";
import Link from "next/link";
import { signedIn } from "@/components/page-boundary";
import { DayStrip } from "@/components/day-strip";
import { AddButton } from "@/components/ui/add-button";
import { Arrow, Icon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page";
import { StatusDot, StatusIcon, statusClass, type Status } from "@/components/ui/status";
import { DayMark, MonthBoard, type BoardDay } from "@/components/month-board";
import { Timeline, TimelineItem } from "@/components/ui/timeline";
import { SpotIcon } from "@/components/where-now";
import { getDictionary, getLocale } from "@/i18n/server";
import { clock12, clockWords, dmy, fmt, halfDay } from "@/i18n/format";
import { addMonths, dayDots, isMonth, monthGrid, monthOf, weekDays, weekStart, weekday } from "@/lib/calendar";
import { clashWords } from "@/lib/clash-words";
import { cardStatusText, placeLine } from "@/lib/card-words";
import { type Spot } from "@/lib/day-states";
import { stateName } from "@/lib/state-names";
import { houseOf } from "@/lib/term";
import { addDaysKey, istDayRange, parseDateKey, todayKey } from "@/lib/time";
import { cardsBetween, type ProgrammeCard } from "@/server/programmes";
import { getMember } from "@/server/member";
import { sessionViews } from "@/server/sessions";
import { SessionEdit } from "@/components/sitting";
import { dayStates } from "@/server/where";

const MORE_AFTER = 4;
/** Dates waiting on each side of the seven of the week view. */
const AROUND = 14;

// കലണ്ടർ (cal-01 month, cal-03 week). The week opens on its Sunday and moves date by date with a
// sideways scroll (DayStrip), so ?w= is any date: the first of the seven shown. In the month a tap on a date shows its schedule below (?d=, MonthBoard).
export default signedIn(async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  await io();
  const q = await searchParams;
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const w = t.calendar;
  const today = todayKey();
  const now = new Date();
  const view = q.v === "w" ? "w" : "m";
  const month = isMonth(q.m) ? q.m : monthOf(today);
  const askedWeek = typeof q.w === "string" && isMonth(q.w.slice(0, 7)) && parseDateKey(q.w) ? q.w : weekStart(today);

  const days = view === "m" ? monthGrid(month).flat().filter((d): d is string => d !== null) : Array.from({ length: 7 + 2 * AROUND }, (_, i) => addDaysKey(askedWeek, i - AROUND));
  const from = istDayRange(days[0]).start;
  const to = istDayRange(days[days.length - 1]).end;
  const [cards, states, member] = await Promise.all([cardsBetween(from, to, now), dayStates(days[0], days[days.length - 1]), getMember()]);
  const clashes = view === "m" ? await clashesOfDays(prisma, days) : new Map<string, never>();
  // The house's session a day belongs to: it can be changed as a whole from there.
  const house = member ? houseOf(member.post) : null;
  const sessions = view === "m" ? await sessionViews(prisma, house, now) : [];
  const byDay = new Map<string, ProgrammeCard[]>();
  for (const c of cards) byDay.set(c.date, [...(byDay.get(c.date) ?? []), c]);

  const [y, m] = month.split("-").map(Number);
  const weekEnd = addDaysKey(askedWeek, 6);
  const [wy, wm] = weekEnd.split("-").map(Number);
  const title =
    view === "m" ? (
      <>
        {t.months[m - 1]}
        <small>{y}</small>
      </>
    ) : (
      <>
        {Number(askedWeek.slice(8))} – {Number(weekEnd.slice(8))}
        <small>
          {t.months[wm - 1]} {wy}
        </small>
      </>
    );
  const prev = view === "m" ? `/calendar?m=${addMonths(month, -1)}` : `/calendar?v=w&w=${addDaysKey(askedWeek, -7)}`;
  const nextHref = view === "m" ? `/calendar?m=${addMonths(month, 1)}` : `/calendar?v=w&w=${addDaysKey(askedWeek, 7)}`;
  const countText = (n: number) => (n === 1 ? w.countOne : fmt(w.count, { n }));
  const week = weekDays(askedWeek);
  const weekCount = week.some((k) => byDay.has(k));
  const spotName = (x: Spot) => (x === "PARL" ? t.where.inParliament : x === "ASM" ? t.prog.kinds.assembly : stateName(x, locale));
  const whereOf = (key: string) => (states.get(key)?.spots ?? []).map(spotName).join(", ");
  const labelOf = (key: string) => fmt(w.dayLabel, { date: dmy(key), weekday: t.days[weekday(key)], n: byDay.has(key) ? countText(byDay.get(key)!.length) : t.common.none }) + (whereOf(key) ? `, ${whereOf(key)}` : "");
  // The states seen this month, for the line under it.
  const seen = [...new Set(days.flatMap((k) => states.get(k)?.spots ?? []))];
  const asked = typeof q.d === "string" && days.includes(q.d) ? q.d : null;
  const chosen = asked ?? (days.includes(today) ? today : (days.find((k) => byDay.has(k)) ?? days[0]));
  const board = (key: string): BoardDay => {
    const list = byDay.get(key) ?? [];
    const session = sessions.find((s) => s.days.some((d) => d.date === key));
    return {
      dots: dayDots(list.map((c) => c.status)),
      has: list.length > 0,
      label: labelOf(key),
      spots: states.get(key)?.spots ?? [],
      where: whereOf(key),
      parliament: states.get(key)?.parliament ?? false,
      list: list.length ? (
        <>
        <Timeline>
          {list.map((c) => (
            <Fragment key={c.id}>
              {c.stored === "planned" && (c.status === "next" || c.status === "now") ? <WayLine t={t} way={undefined} to={c.id} day={key} clash={clashWords(t, locale, clashes.get(c.id), list)} /> : null}
              <TimelineItem href={`/programmes/${c.id}`} status={c.status} time={clock12(c.start)} part={halfDay(c.start)} title={c.kind === "private" ? t.prog.privateBusy : c.title} place={placeLine(t, c, clockWords)} statusText={cardStatusText(t, c)} />
            </Fragment>
          ))}
        </Timeline>
        {session && house ? <SessionEdit key={session.digest} house={house} days={session.days} digest={session.digest} /> : null}
        </>
      ) : (
        <div className="empty">{w.noDay}</div>
      ),
    };
  };
  const cell = (key: string) => {
    const aside = !week.includes(key);
    const list = byDay.get(key) ?? [];
    const d = Number(key.slice(8));
    return (
      <Link
        key={key}
        href={`/calendar/${key}`}
        className={`cal-cell${list.length ? " has" : ""}${key === today ? " today" : ""}`}
        aria-label={labelOf(key)}
        aria-current={key === today ? "date" : undefined}
        data-week
        // Beside the seven shown: reached by scrolling or the arrows, not by Tab.
        tabIndex={aside ? -1 : undefined}
        aria-hidden={aside || undefined}
      >
        <small>{t.daysShort[weekday(key)]}</small>
        <b>{d}</b>
        <DayMark spots={states.get(key)?.spots ?? []} />
        <span className="cal-dots" aria-hidden="true">
          {dayDots(list.map((c) => c.status)).map((s, i) => (
            <StatusDot key={i} status={s} />
          ))}
        </span>
      </Link>
    );
  };

  return (
    <>
      <PageHeader title={title}>
        <div className="cal-bar">
          <nav className="cal-seg" aria-label={w.view}>
            <Link href={`/calendar?m=${view === "w" ? monthOf(askedWeek) : month}`} aria-current={view === "m" ? "page" : undefined}>
              {w.month}
            </Link>
            <Link href={`/calendar?v=w&w=${view === "m" ? weekStart(monthOf(today) === month ? today : `${month}-01`) : askedWeek}`} aria-current={view === "w" ? "page" : undefined}>
              {w.week}
            </Link>
          </nav>
          <Link href={prev} className="head-btn press cal-nav" aria-label={view === "m" ? w.prevMonth : w.prevWeek} data-swipe-prev>
            <Icon name="prev" />
          </Link>
          <Link href={nextHref} className="head-btn press cal-nav" aria-label={view === "m" ? w.nextMonth : w.nextWeek} data-swipe-next>
            <Icon name="next" />
          </Link>
        </div>
      </PageHeader>
      <div className="cal-body">
        {view === "m" ? (
          <MonthBoard
            key={`${month}:${asked ?? ""}`}
            month={month}
            rows={monthGrid(month)}
            days={Object.fromEntries(days.map((k) => [k, board(k)]))}
            first={chosen}
            today={today}
            house={house}
            legend={
              <p className="cal-legend">
                {(
                  [
                    ["done", w.legendDone],
                    ["now", t.status.now],
                    ["next", w.legendNext],
                    ["ask", w.legendAsk],
                    ["no", w.legendNo],
                  ] as [Status, string][]
                ).map(([x, l]) => (
                  <span key={x}>
                    <StatusDot status={x} />
                    {l}
                  </span>
                ))}
                {seen.map((x) => (
                  <span key={x}>
                    <SpotIcon spot={x} className="cal-key" />
                    {spotName(x)}
                  </span>
                ))}
              </p>
            }
          />
        ) : (
          <DayStrip days={days} start={askedWeek} label={w.week} cells={days.map(cell)}>
            {weekCount ? null : <div className="empty">{w.noWeek}</div>}
            {week
              .filter((k) => byDay.has(k))
              .map((k) => {
                const list = byDay.get(k)!;
                return (
                  <section key={k} className="wk-day">
                    <h2 className={`wk-head${k === today ? " today" : ""}`}>
                      <Link href={`/calendar/${k}`}>
                        <b>
                          {t.days[weekday(k)]}, {Number(k.slice(8))}
                        </b>
                        {k === today ? <span>{w.today}</span> : null}
                      </Link>
                      <span className="wk-count">{countText(list.length)}</span>
                    </h2>
                    <div className="wk-list">
                      {list.slice(0, MORE_AFTER).map((c) => (
                        <Link key={c.id} href={`/programmes/${c.id}`} className={`wk-item ${statusClass(c.status)}`}>
                          <time>
                            {clock12(c.start)}
                            <small>{halfDay(c.start)}</small>
                          </time>
                          <span className={c.status === "no" || c.status === "put" ? "is-off" : undefined}>{c.kind === "private" ? t.prog.privateBusy : c.title}</span>
                          <StatusIcon status={c.status} />
                          <Arrow />
                        </Link>
                      ))}
                      {list.length > MORE_AFTER ? (
                        <Link href={`/calendar/${k}`} className="wk-more">
                          {fmt(w.more, { n: list.length - MORE_AFTER })}
                        </Link>
                      ) : null}
                    </div>
                  </section>
                );
              })}
          </DayStrip>
        )}
      </div>
      {view === "w" ? <AddButton href={`/programmes/new?back=/calendar`} label={t.common.addProgramme} /> : null}
    </>
  );
});

