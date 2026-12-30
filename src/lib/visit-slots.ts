// Where a visit to a work fits into a day (owner, 25 Dec 2026): after which programme and before
// which. Pure. It only suggests: a person adds it, and no programme is ever moved. Beside a private
// programme, one without a place on the map, or a flight, nothing is suggested: the time there is not known.
import { VISIT_MINUTES } from "./programme-rules";
import { minutesForKm, roadKmBetween, type Point } from "./travel-estimate";

export interface Stop {
  title: string;
  /** To be there by. */
  due: Date;
  until: Date;
  point: Point | null;
  /** Private: neither its name nor its travel may be used. */
  hidden: boolean;
  /** A flight or train on the way there, or away from it. */
  legBefore: boolean;
  legAfter: boolean;
  /** A break planned on the way there, in minutes. */
  pause?: number;
}

export interface Slot {
  start: Date;
  /** They have to go on by then. */
  until: Date;
  after: string | null;
  before: string | null;
  /** The extra minutes on the road. */
  extra: number;
}

const MIN = 60_000;
const STEP = 5 * MIN;
const up = (ms: number) => Math.ceil(ms / STEP) * STEP;
const down = (ms: number) => Math.floor(ms / STEP) * STEP;
const minutes = (a: Point, b: Point) => minutesForKm(roadKmBetween(a, b));

export interface SlotInput {
  work: Point;
  /** In time order, without the ones called off. */
  stops: readonly Stop[];
  /** Where the day starts. */
  from: Point | null;
  now: Date;
  /** Nothing before or after this. */
  opens: Date;
  closes: Date;
  /** Kept free before a programme, in minutes. */
  buffer: number;
  limit?: number;
}

/** The best places in the day first: the least extra travel, then the earlier one. */
export function visitSlots({ work, stops, from, now, opens, closes, buffer, limit = 3 }: SlotInput): Slot[] {
  const out: Slot[] = [];
  const stay = VISIT_MINUTES * MIN;
  for (let i = 0; i <= stops.length; i++) {
    const a = i > 0 ? stops[i - 1] : null;
    const b = i < stops.length ? stops[i] : null;
    if (!a && !b) break;
    if (a && (a.hidden || !a.point || a.legAfter)) continue;
    if (b && (b.hidden || !b.point || b.legBefore)) continue;
    const start = a?.point ?? from;
    const there = start ? minutes(start, work) : 0;
    const on = b ? minutes(work, b.point!) : 0;
    const earliest = up(Math.max(opens.getTime(), Math.max(now.getTime(), a ? a.until.getTime() : 0) + there * MIN));
    const latest = down(b ? b.due.getTime() - (buffer + on + (b.pause ?? 0)) * MIN - stay : closes.getTime() - stay);
    if (earliest > latest) continue;
    // Before the first programme the day is not made longer than needed; else as soon as the way allows.
    const at = a ? earliest : latest;
    const direct = start && b ? minutes(start, b.point!) : 0;
    out.push({ start: new Date(at), until: new Date(latest + stay), after: a?.title ?? null, before: b?.title ?? null, extra: Math.max(0, there + on - direct) });
  }
  return out.sort((x, y) => x.extra - y.extra || x.start.getTime() - y.start.getTime()).slice(0, limit);
}
