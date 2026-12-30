import Link from "next/link";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt, minutesText } from "@/i18n/format";
import { BreakTool } from "@/components/break-tool";
import { thereAt } from "@/lib/trip-break";
import { breakOn, fromWords, leftWords, pauseWords, sizeWords } from "@/lib/way-words";
import { timeOn } from "@/lib/when-words";
import type { Way } from "@/server/day-ways";
import type { OnWay } from "@/server/on-way-here";
import type { ProgrammeCard } from "@/server/programmes";
import { ClashMark, SaidMark, type ClashWords } from "./clash-mark";
import { Icon } from "./icons";

/** On the day's line, before the programme `to`: from where, when to leave, how far (DECISIONS 31). `day`: a time on another one says its date.
 * `card`: once "left" is marked, that time stands in place of when to leave (27 Dec 2026), and the green mark reads it from here.
 * `car`: "from here: Rajan", where the car changes. `tool`: the cup for a break is offered; `mine`: they are with them, so they may say one on the way. `onWay`: how far it still is. */
export function WayLine({ t, way, to, day, card, clash = null, car, tool = false, mine = false, onWay = null }: { mine?: boolean; onWay?: OnWay | null; card?: Pick<ProgrammeCard, "left" | "arrived" | "title" | "due">; t: Dictionary; way: Way | undefined; to: string; day: string; /** The two do not fit: a red "!" that says why. */ clash?: ClashWords | null; car?: string; tool?: boolean }) {
  const from = way ? (way.gone && !card?.left ? fmt(t.trip.overAt, { time: timeOn(way.gone, day) }) : fromWords(t, way.from, way.name)) : null;
  const size = way ? sizeWords(t, way) : null;
  const mark = clash ? <ClashMark words={clash} /> : null;
  const left = card?.left ?? null;
  if (!left && !car && (!way || (!from && !size))) return mark ? <div className="tl-way is-mark">{mark}</div> : null;
  const said = way?.said && !clash && !left ? way.said : null;
  const pause = way?.pause ?? null;
  const taken = pause?.taken ?? 0;
  const on = pause?.until && pause.until > new Date() && !card?.arrived ? pause.until : null;
  const far = onWay && !card?.arrived ? leftWords(t, onWay) : null;
  const cup =
    tool && (!left || mine) && way && card && !card.arrived && way.minutes !== 0 && !way.far ? (
      <BreakTool
        programmeId={to}
        version={way.version}
        title={card.title}
        plan={pause?.minutes ? { minutes: pause.minutes, kind: pause.kind ?? "rest", place: pause.place ?? null, onWay: pause.onWay } : null}
        left={left && { at: left.getTime(), road: way.minutes, taken, due: card.due.getTime() }}
        until={on && breakOn(t, pause!, day)}
      />
    ) : null;
  return (
    <div
      className={left ? "tl-way is-left" : "tl-way"}
      data-left={left?.getTime()}
      data-there={left && way?.minutes && !way.far ? thereAt(left, way.minutes, taken).getTime() : undefined}
      data-taken={left && taken ? taken * 60_000 : undefined}
      data-pause={left && on ? on.getTime() : undefined}
      data-arrived={left && card?.arrived ? "" + card.arrived.getTime() : undefined}
    >
      <i aria-hidden="true">
        <Icon name={left && on ? "cup" : "car"} />
      </i>
      <span>
        {from ? <small>{from}</small> : null}
        {left ? <b>{card?.arrived ? fmt(t.trip.leftArrived, { a: timeOn(left, day), b: timeOn(card.arrived, day) }) : fmt(t.trip.leftAt, { time: timeOn(left, day) })}</b> : way?.leaveBy && !card?.arrived ? <b>{fmt(t.trip.leaveAt, { time: timeOn(way.leaveBy, day) })}</b> : null}
        {!way ? null : left ? (
          size ? <small>{size}</small> : null
        ) : way.far && !card?.arrived ? (
          <>
            <b>{t.trip.far}</b>
            <Link href={`/programmes/${to}/trip?add=flight`} className="tl-far press">
              {t.gapMark.farAdd}
            </Link>
          </>
        ) : (
          <small>{size ?? t.trip.wayUnknown}</small>
        )}
        {car ? <small className="tl-car">{car}</small> : null}
        {pause && !(left && !pause.taken && card?.arrived) ? <small className={on ? "tl-pause is-on" : "tl-pause"}>{on ? breakOn(t, pause, day) : pauseWords(t, pause)}</small> : null}
        {onWay && far ? (
          // Not a <Link>: the place is looked up at the tap, never beforehand.
          <a href={`/api/live-place/${onWay.mapId}`} target="_blank" rel="noopener noreferrer" className="tl-left press" aria-label={`${far} · ${t.pause.seeMap}`}>
            <Icon name="here" />
            {far}
          </a>
        ) : null}
        {way?.short && !left ? <small className="is-late">{fmt(t.pause.short, { time: minutesText(way.short, t.trip) })}</small> : null}
        {said ? <SaidMark id={said.id} label={fmt(t.gapMark.said, { a: said.title, time: minutesText(said.minutes, t.trip) })} say={fmt(t.gapMark.saidSay, { a: said.title, there: minutesText(said.minutes, t.trip), time: timeOn(said.until, day) })} /> : null}
      </span>
      {cup || mark ? (
        <div className="tl-tools">
          {mark}
          {cup}
        </div>
      ) : null}
    </div>
  );
}
