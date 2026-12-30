"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ParliamentMark, SittingAdd, type House } from "@/components/sitting";
import { AddButton } from "@/components/ui/add-button";
import { Icon } from "@/components/ui/icons";
import { StatusDot, type Status } from "@/components/ui/status";
import { SpotIcon } from "@/components/where-now";
import { useT } from "@/i18n/client";
import { dmy } from "@/i18n/format";
import { mainSpot, type Spot } from "@/lib/day-states";
import { weekday } from "@/lib/calendar";

export interface BoardDay {
  dots: Status[];
  has: boolean;
  /** Said for the whole date: "25/12/2026, Friday, 2 programmes, Delhi". */
  label: string;
  spots: Spot[];
  /** The names of those states, for the line above the day's list. */
  where: string;
  parliament: boolean;
  /** The day's programmes, drawn on the server. */
  list: ReactNode;
}

/** The small picture of a day's state at the corner of its date. */
export function DayMark({ spots }: { spots: Spot[] }) {
  const spot = mainSpot(spots);
  return spot ? <SpotIcon spot={spot} className={`cal-spot${spot === "PARL" || spot === "ASM" ? " cal-delhi" : ""}`} /> : null;
}

/**
 * The month: a tap on a date shows its schedule below, at once; the corner arrows open that date
 * alone on the whole screen. The address keeps the chosen date, so "back" comes to it again.
 */
export function MonthBoard({ month, rows, days, first, today, house, legend }: { month: string; rows: (string | null)[][]; days: Record<string, BoardDay>; first: string; today: string; /** The member's own house, whose sittings may be added. */ house: House | null; legend: ReactNode }) {
  const t = useT();
  const w = t.calendar;
  const [day, setDay] = useState(first);
  const d = days[day];
  const choose = (k: string) => {
    setDay(k);
    window.history.replaceState(null, "", `/calendar?m=${month}&d=${k}`);
  };
  return (
    <>
      <div className="cal-card">
      <div className="cal-wk" aria-hidden="true">
        {t.daysShort.map((x) => (
          <span key={x}>{x}</span>
        ))}
      </div>
      {rows.map((row, i) => (
        <div key={i} className={`cal-row${row.includes(today) ? " is-week" : ""}`}>
          {row.map((k, j) =>
            k ? (
              <Link
                key={k}
                href={`/calendar/${k}`}
                prefetch={false}
                className={`cal-cell${days[k].has ? " has" : ""}${k === today ? " today" : ""}${k === day ? " is-day" : ""}`}
                aria-label={days[k].label}
                aria-current={k === day ? "true" : k === today ? "date" : undefined}
                onClick={(e) => {
                  // With a key held it opens in a new tab, like any link.
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  choose(k);
                }}
              >
                <b>{Number(k.slice(8))}</b>
                <DayMark spots={days[k].spots} />
                <span className="cal-dots" aria-hidden="true">
                  {days[k].dots.map((s, n) => (
                    <StatusDot key={n} status={s} />
                  ))}
                </span>
              </Link>
            ) : (
              <span key={j} className="cal-cell is-empty" />
            ),
          )}
        </div>
      ))}
      </div>
      {legend}
      <section className="cal-day" aria-label={d.label}>
        <h2 className="cal-day-head">
          <span aria-live="polite">
            <b>{dmy(day)}</b>
            <small>
              {t.days[weekday(day)]}
              {day === today ? ` · ${w.today}` : ""}
            </small>
          </span>
          {d.spots.length ? (
            <span className="cal-day-where">
              {d.spots.map((s) => (
                <SpotIcon key={s} spot={s} />
              ))}
              <small>{d.where}</small>
            </span>
          ) : null}
          <Link href={`/calendar/${day}`} className="icon-btn press" aria-label={w.fullScreen} title={w.fullScreen}>
            <Icon name="expand" />
          </Link>
        </h2>
        <div key={day} className="cal-day-list">
          {d.list}
          {d.parliament ? <ParliamentMark date={day} /> : house && !d.spots.includes(house === "assembly" ? "ASM" : "PARL") ? <SittingAdd key={day} house={house} date={day} /> : null}
        </div>
      </section>
      <AddButton href={`/programmes/new?date=${day}&back=${encodeURIComponent(`/calendar?m=${month}&d=${day}`)}`} label={t.common.addProgramme} />
    </>
  );
}
