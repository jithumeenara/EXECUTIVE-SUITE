import { io } from "next/cache";
import Link from "next/link";
import { signedIn } from "@/components/page-boundary";
import { DayStrip } from "@/components/day-strip";
import { AddButton } from "@/components/ui/add-button";
import { Arrow, Icon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page";
import { StatusDot, StatusIcon, statusClass, type Status } from "@/components/ui/status";
import { LineCard } from "@/components/ui/tint-card";
import { Parliament } from "@/components/where-now";
import { getDictionary, getLocale } from "@/i18n/server";
import { clock12, dmy, fmt, halfDay } from "@/i18n/format";
import { addMonths, dayDots, isMonth, monthGrid, monthOf, weekDays, weekStart, weekday } from "@/lib/calendar";
import { durationText } from "@/lib/issue-text";
import { addDaysKey, istDayRange, parseDateKey, todayKey } from "@/lib/time";
import { cardsBetween, nextProgramme, type ProgrammeCard } from "@/server/programmes";
import { delhiDays } from "@/server/where";

const MORE_AFTER = 4;
/** Dates waiting on each side of the seven of the week view. */
const AROUND = 14;

// കലണ്ടർ (cal-01 month, cal-03 week). The week opens on its Sunday and moves date by date with a
// sideways scroll (DayStrip), so ?w= is any date: the first of the seven shown. A tap on a date opens the full-screen day.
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
  const [cards, delhi, next] = await Promise.all([cardsBetween(from, to, now), delhiDays(days[0], days[days.length - 1]), nextProgramme(now)]);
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
  const cell = (key: string, inWeek = false) => {
    const aside = inWeek && !week.includes(key);
    const list = byDay.get(key) ?? [];
    const d = Number(key.slice(8));
    return (
      <Link
        key={key}
        href={`/calendar/${key}`}
        className={`cal-cell${list.length ? " has" : ""}${key === today ? " today" : ""}`}
        aria-label={fmt(w.dayLabel, { date: dmy(key), weekday: t.days[weekday(key)], n: list.length ? countText(list.length) : t.common.none }) + (delhi.has(key) ? `, ${t.where.delhiDay}` : "")}
        aria-current={key === today ? "date" : undefined}
        data-week={inWeek || undefined}
        // Beside the seven shown: reached by scrolling or the arrows, not by Tab.
        tabIndex={aside ? -1 : undefined}
        aria-hidden={aside || undefined}
      >
        {inWeek ? <small>{t.daysShort[weekday(key)]}</small> : null}
        <b>{d}</b>
        {delhi.has(key) ? <Parliament className="cal-delhi" /> : null}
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
          <>
            <div className="cal-wk" aria-hidden="true">
              {t.daysShort.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            {monthGrid(month).map((row, i) => (
              <div key={i} className="cal-row">
                {row.map((k, j) => (k ? cell(k) : <span key={j} className="cal-cell is-empty" />))}
              </div>
            ))}
            <p className="cal-legend">
              {(
                [
                  ["done", w.legendDone],
                  ["next", w.legendNext],
                  ["ask", w.legendAsk],
                  ["no", w.legendNo],
                ] as [Status, string][]
              ).map(([s, l]) => (
                <span key={s}>
                  <StatusDot status={s} />
                  {l}
                </span>
              ))}
              {delhi.size ? (
                <span>
                  <Parliament className="cal-delhi" />
                  {t.where.delhiDay}
                </span>
              ) : null}
            </p>
            {next ? (
              <LineCard
                status="next"
                href={`/programmes/${next.id}`}
                kicker={next.date === today ? fmt(w.nextLeft, { left: durationText(Math.max(1, Math.round((next.due.getTime() - now.getTime()) / 60000)), locale) }) : fmt(w.nextOn, { date: dmy(next.date) })}
                title={next.kind === "private" ? t.prog.privateBusy : next.title}
              />
            ) : null}
          </>
        ) : (
          <DayStrip days={days} start={askedWeek} label={w.week} cells={days.map((k) => cell(k, true))}>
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
      <AddButton href={`/programmes/new?back=/calendar`} label={t.common.addProgramme} />
    </>
  );
});

