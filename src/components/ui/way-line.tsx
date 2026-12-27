import Link from "next/link";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt, minutesText } from "@/i18n/format";
import { fromWords, sizeWords } from "@/lib/way-words";
import { timeOn } from "@/lib/when-words";
import type { Way } from "@/server/day-ways";
import { ClashMark, SaidMark, type ClashWords } from "./clash-mark";
import { Icon } from "./icons";

/** On the day's line, before the programme `to`: from where, when to leave, how far (DECISIONS 31). `day`: a time on another one says its date. */
export function WayLine({ t, way, to, day, clash = null }: { t: Dictionary; way: Way | undefined; to: string; day: string; /** The two do not fit: a red "!" that says why. */ clash?: ClashWords | null }) {
  const from = way ? fromWords(t, way.from, way.name) : null;
  const size = way ? sizeWords(t, way) : null;
  const mark = clash ? <ClashMark words={clash} /> : null;
  if (!way || (!from && !size)) return mark ? <div className="tl-way is-mark">{mark}</div> : null;
  const said = way.said && !clash ? way.said : null;
  return (
    <div className="tl-way">
      <i aria-hidden="true">
        <Icon name="car" />
      </i>
      <span>
        {from ? <small>{from}</small> : null}
        {way.leaveBy ? <b>{fmt(t.trip.leaveAt, { time: timeOn(way.leaveBy, day) })}</b> : null}
        {way.far ? (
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
