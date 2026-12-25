import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt } from "@/i18n/format";
import { formatTime } from "@/lib/time";
import { fromWords, sizeWords } from "@/lib/way-words";
import type { Way } from "@/server/day-ways";
import { Icon } from "./icons";

/** On the day's line, before a programme: from where, when to leave, how far (DECISIONS 31). */
export function WayLine({ t, way, clock }: { t: Dictionary; way: Way | undefined; clock: (hhmm: string) => string }) {
  if (!way) return null;
  const from = fromWords(t, way.from, way.name);
  const size = sizeWords(t, way);
  if (!from && !size) return null;
  return (
    <p className="tl-way">
      <i aria-hidden="true">
        <Icon name="car" />
      </i>
      <span>
        {from ? <small>{from}</small> : null}
        {way.leaveBy ? <b>{fmt(t.trip.leaveAt, { time: clock(formatTime(way.leaveBy)) })}</b> : null}
        <small>{size ?? t.trip.wayUnknown}</small>
      </span>
    </p>
  );
}
