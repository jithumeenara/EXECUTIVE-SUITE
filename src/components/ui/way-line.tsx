import Link from "next/link";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt, minutesText } from "@/i18n/format";
import { fromWords, sizeWords } from "@/lib/way-words";
import { timeOn } from "@/lib/when-words";
import type { Way } from "@/server/day-ways";
import type { ProgrammeCard } from "@/server/programmes";
import { ClashMark, SaidMark, type ClashWords } from "./clash-mark";
import { Icon } from "./icons";

/** On the day's line, before the programme `to`: from where, when to leave, how far (DECISIONS 31). `day`: a time on another one says its date.
 * `card`: once "left" is marked, that time stands in place of when to leave (27 Dec 2026), and the green mark reads it from here. */
export function WayLine({ t, way, to, day, card, clash = null }: { card?: Pick<ProgrammeCard, "left" | "arrived">; t: Dictionary; way: Way | undefined; to: string; day: string; /** The two do not fit: a red "!" that says why. */ clash?: ClashWords | null }) {
  const from = way ? (way.gone && !card?.left ? fmt(t.trip.overAt, { time: timeOn(way.gone, day) }) : fromWords(t, way.from, way.name)) : null;
  const size = way ? sizeWords(t, way) : null;
  const mark = clash ? <ClashMark words={clash} /> : null;
  const left = card?.left ?? null;
  if (!left && (!way || (!from && !size))) return mark ? <div className="tl-way is-mark">{mark}</div> : null;
  const said = way?.said && !clash && !left ? way.said : null;
  return (
    <div
      className={left ? "tl-way is-left" : "tl-way"}
      data-left={left?.getTime()}
      data-there={left && way?.minutes && !way.far ? left.getTime() + way.minutes * 60_000 : undefined}
      data-arrived={left && card?.arrived ? "" + card.arrived.getTime() : undefined}
    >
      <i aria-hidden="true">
        <Icon name="car" />
      </i>
      <span>
        {from ? <small>{from}</small> : null}
        {left ? <b>{card?.arrived ? fmt(t.trip.leftArrived, { a: timeOn(left, day), b: timeOn(card.arrived, day) }) : fmt(t.trip.leftAt, { time: timeOn(left, day) })}</b> : way?.leaveBy && !card?.arrived ? <b>{fmt(t.trip.leaveAt, { time: timeOn(way.leaveBy, day) })}</b> : null}
        {left ? (
          size ? <small>{size}</small> : null
        ) : way?.far && !card?.arrived ? (
          <>
            <b>{t.trip.far}</b>
            <Link href={`/programmes/${to}/trip?add=flight`} className="tl-far press">
              {t.gapMark.farAdd}
            </Link>
          </>
        ) : (
          <small>{size ?? t.trip.wayUnknown}</small>
        )}
        {said ? <SaidMark id={said.id} label={fmt(t.gapMark.said, { a: said.title, time: minutesText(said.minutes, t.trip) })} say={fmt(t.gapMark.saidSay, { a: said.title, there: minutesText(said.minutes, t.trip), time: timeOn(said.until, day) })} /> : null}
      </span>
      {mark}
    </div>
  );
}
