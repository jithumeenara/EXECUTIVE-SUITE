// How far the day has come (owner, 26 Dec 2026): the green mark on the day's line. Pure, by the
// clock; "arrived" and "left" marked by somebody count before the times on the schedule.

/** From when to when a programme takes the member up, in ms. */
export type Span = readonly [from: number, to: number];
/** `on`: at programme `index`. `between`: `part` of the time between `index` and the next one is over. */
export type Progress = { at: "before" } | { at: "after" } | { at: "on"; index: number } | { at: "between"; index: number; part: number };

export function progressAt(spans: readonly Span[], now: number): Progress {
  // Two at the same time: the one that began last.
  const index = spans.findLastIndex(([from]) => from <= now);
  if (index < 0) return { at: "before" };
  const [, to] = spans[index];
  if (now < to) return { at: "on", index };
  if (index === spans.length - 1) return { at: "after" };
  const room = spans[index + 1][0] - to;
  return { at: "between", index, part: room > 0 ? Math.min(1, (now - to) / room) : 1 };
}

interface Marked {
  startsAt: Date;
  reachAt: Date | null;
  endsAt: Date;
  overAt?: Date | null;
  trip?: { arrivedAt: Date | null } | null;
}

export function spanOf(p: Marked): Span {
  const from = Math.min(p.startsAt.getTime(), p.reachAt?.getTime() ?? Infinity, p.trip?.arrivedAt?.getTime() ?? Infinity);
  return [from, Math.max(from, p.overAt?.getTime() ?? p.endsAt.getTime())];
}
