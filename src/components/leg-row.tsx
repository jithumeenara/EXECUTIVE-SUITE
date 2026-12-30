import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { ListRow } from "@/components/ui/list-box";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { clockWords, dmy, fmt, minutesText } from "@/i18n/format";
import { formatTime, istDateKey } from "@/lib/time";
import { timeOn } from "@/lib/when-words";
import type { DayLeg } from "@/server/journeys";

const nameOf = (t: Dictionary, l: { mode: string; carrier: string | null }) => `${t.trip.modes[l.mode as "flight"] ?? l.mode}${l.carrier ? ` ${l.carrier}` : ""}`;

/** The same in one row, for the dashboard: what, from where to where, and when to leave for it. */
export function LegLine({ t, leg }: { t: Dictionary; leg: DayLeg }) {
  const time = (d: Date) => clockWords(formatTime(d));
  const leave = leg.state === "ahead" && leg.before ? (leg.before.leaveBy ? fmt(t.ticket.leaveAt, { time: timeOn(leg.before.leaveBy, istDateKey(leg.departsAt)) }) : fmt(t.ticket.beAt, { time: timeOn(leg.before.beBy, istDateKey(leg.departsAt)) })) : null;
  const icon = leg.mode === "flight" || leg.mode === "train" ? leg.mode : "car";
  return <ListRow href={`/tickets/${leg.id}`} icon={icon} tone="blue" title={`${nameOf(t, leg)}: ${leg.from} ${time(leg.departsAt)} → ${leg.to} ${time(leg.arrivesAt)}`} note={leave} />;
}

/** A flight or train on the day's line (update 7): the road to the station, the journey itself, the vehicle there. */
export function LegRow({ t, leg, day }: { t: Dictionary; leg: DayLeg; day: string }) {
  const w = t.ticket;
  // Another day than the page's shows its date too.
  const at = (d: Date) => {
    const k = istDateKey(d);
    return `${k === day ? "" : `${dmy(k).slice(0, 5)} `}${clockWords(formatTime(d))}`;
  };
  const rail = leg.mode === "flight" || leg.mode === "train" ? leg.mode : null;
  const road = (m: number | null) => (m === null ? null : fmt(w.roadThere, { road: minutesText(m, t.trip) }));
  const { before, after } = leg;
  const ended = leg.state === "off" || leg.state === "landed";
  return (
    <>
      {before && rail && leg.state === "ahead" ? (
        <div className="tl-way">
          <i aria-hidden="true">
            <Icon name="car" />
          </i>
          <span>
            <b>{before.leaveBy ? fmt(w.leaveAt, { time: at(before.leaveBy) }) : fmt(w.beAt, { time: at(before.beBy) })}</b>
            <small>{[w.toStation[rail], road(before.minutes)].filter(Boolean).join(" · ")}</small>
          </span>
        </div>
      ) : null}
      <Link href={`/tickets/${leg.id}`} className={`tl-leg press${leg.state === "off" ? " is-off" : ""}`}>
        <i aria-hidden="true">
          <Icon name={rail ?? "car"} />
        </i>
        <span className="tl-leg-card">
          <b>{nameOf(t, leg)}</b>
          <span className="tl-leg-times">
            <span>
              {leg.from} <strong>{at(leg.departsAt)}</strong>
            </span>
            <span aria-hidden="true">→</span>
            <span>
              {leg.to} <strong>{at(leg.arrivesAt)}</strong>
            </span>
          </span>
          {leg.state !== "ahead" || leg.was || leg.forNothing ? (
            <span className="leg-tags">
              {leg.state !== "ahead" ? <em className={`leg-tag is-${leg.state}`}>{w.state[leg.state]}</em> : null}
              {leg.was && !ended ? <em className="leg-tag is-due">{w.lateTag}</em> : null}
              {leg.forNothing ? <em className="leg-tag is-off">{w.forNothing}</em> : null}
            </span>
          ) : null}
        </span>
      </Link>
      {after && rail && leg.state !== "off" && after.ride !== "no" ? (
        <Link href={`/tickets/${leg.id}#ride`} className="tl-way is-ride press">
          <i aria-hidden="true">
            <Icon name="car" />
          </i>
          <span>
            <b className={`ride-${after.home ? "ready" : after.ride}`}>{after.home ? fmt(w.homeCar, { who: after.home }) : after.driver ? fmt(w.driverIs, { name: after.driver }) : `${fmt(w.rideIn, { place: leg.to })}: ${w.rideStates[after.ride]}`}</b>
            <small>{[after.wait, road(after.minutes)].filter(Boolean).join(" · ")}</small>
            {after.reachAt ? <small className={after.late ? "is-late" : undefined}>{fmt(after.late ? w.reachLate : w.reach, { time: at(after.reachAt) })}</small> : null}
          </span>
        </Link>
      ) : null}
    </>
  );
}

/** The day's programmes and journeys in the order of the day: a journey stands before the first programme it leaves before. */
export function inOrder<C extends { id: string; start: string; date: string }>(cards: readonly C[], legs: readonly DayLeg[], day: string): ({ card: C } | { leg: DayLeg })[] {
  const key = (l: DayLeg) => (l.leavesToday ? `${istDateKey(l.departsAt)} ${formatTime24(l.departsAt)}` : `${istDateKey(l.arrivesAt)} ${formatTime24(l.arrivesAt)}`);
  const out: ({ card: C } | { leg: DayLeg })[] = [];
  const rest = [...legs].sort((a, b) => key(a).localeCompare(key(b)));
  for (const card of cards) {
    const start = `${card.date < day ? card.date : day} ${card.start}`;
    while (rest.length && key(rest[0]) < start) out.push({ leg: rest.shift()! });
    out.push({ card });
  }
  return [...out, ...rest.map((leg) => ({ leg }))];
}
const formatTime24 = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
