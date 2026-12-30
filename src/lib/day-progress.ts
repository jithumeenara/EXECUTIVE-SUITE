// How far the day has come (owner, 26 Dec 2026): the green mark on the day's line. Pure, by the
// clock; "arrived" and "left" marked by somebody count before the times on the schedule.

/** From when to when a programme takes the member up, in ms. */
export type Span = readonly [from: number, to: number];
/** Under way to a programme: when they left, and when they should be there (null: the road is not known); of that, the breaks, and the end of the one going on. In ms. */
export type Going = readonly [left: number, there: number | null, taken?: number, until?: number | null];
/**
 * `on`: at programme `index`. `between`: `part` of the time between `index` and the next one is over.
 * `way`: "left" was marked for programme `index`, and `part` of the way there is over, by the time it takes.
 */
export type Progress = { at: "way"; index: number; part: number } | { at: "before" } | { at: "after" } | { at: "on"; index: number } | { at: "between"; index: number; part: number };

/** Never quite there by the clock alone: that is for "arrived", or the time of the programme. */
const NEARLY = 0.95;

/** What somebody marked counts before the times: under way until "arrived", the start, or the end of the road. */
function underWay(spans: readonly Span[], going: readonly (Going | null)[], now: number): Progress | null {
  for (let i = spans.length - 1; i >= 0; i--) {
    const g = going[i];
    if (!g || g[0] > now) continue;
    const [left, there, taken = 0, until = null] = g;
    if (now >= Math.max(there ?? 0, spans[i][0])) continue;
    // Another one began after they left: that is where they are.
    if (spans.some(([from], k) => k !== i && from <= now && (k > i || from > left))) continue;
    // On a break they stand still: only the road counts, up to where it began.
    const length = (there ?? spans[i][0]) - left - (there === null ? 0 : taken);
    const gone = Math.max(0, (until !== null && until > now ? until : now) - left - taken);
    return { at: "way", index: i, part: length > 0 ? Math.min(NEARLY, gone / length) : NEARLY };
  }
  return null;
}

/** `going`: one for each span, null when "left" is not marked or they are there. */
export function progressAt(spans: readonly Span[], now: number, going: readonly (Going | null)[] = []): Progress {
  const way = underWay(spans, going, now);
  if (way) return way;
  // Two at the same time: the one that began last.
  const index = spans.findLastIndex(([from]) => from <= now);
  if (index < 0) return { at: "before" };
  const [, to] = spans[index];
  if (now < to) return { at: "on", index };
  if (index === spans.length - 1) return { at: "after" };
  const room = spans[index + 1][0] - to;
  return { at: "between", index, part: room > 0 ? Math.min(1, (now - to) / room) : 1 };
}

/** What stands on the line now. It changes when one begins or ends too, also while they are on the way: the words come from the server. */
export function standingAt(spans: readonly Span[], now: number, going: readonly (Going | null)[] = []): string {
  const key = (p: Progress) => ("index" in p ? `${p.at}${p.index}` : p.at);
  return `${key(progressAt(spans, now, going))} ${key(progressAt(spans, now))}`;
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
