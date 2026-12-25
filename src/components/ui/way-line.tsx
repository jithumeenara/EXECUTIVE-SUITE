import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt } from "@/i18n/format";
import { formatTime } from "@/lib/time";
import { fromWords, sizeWords } from "@/lib/way-words";
import type { Way } from "@/server/day-ways";
import { ClashMark, type ClashWords } from "./clash-mark";
import { Icon } from "./icons";

/** On the day's line, before a programme: from where, when to leave, how far (DECISIONS 31). */
export function WayLine({ t, way, clock, clash = null }: { t: Dictionary; way: Way | undefined; clock: (hhmm: string) => string; /** The two do not fit: a red "!" that says why. */ clash?: ClashWords | null }) {
  const from = way ? fromWords(t, way.from, way.name) : null;
  const size = way ? sizeWords(t, way) : null;
  const mark = clash ? <ClashMark words={clash} /> : null;
  if (!way || (!from && !size)) return mark ? <div className="tl-way is-mark">{mark}</div> : null;
  return (
    <div className="tl-way">
      <i aria-hidden="true">
        <Icon name="car" />
      </i>
      <span>
        {from ? <small>{from}</small> : null}
        {way.leaveBy ? <b>{fmt(t.trip.leaveAt, { time: clock(formatTime(way.leaveBy)) })}</b> : null}
        <small>{size ?? t.trip.wayUnknown}</small>
      </span>
      {mark}
    </div>
  );
}
