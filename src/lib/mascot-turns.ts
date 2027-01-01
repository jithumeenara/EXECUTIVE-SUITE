// When the mascot says what (owner, 1 Jan 2027: "the important first, then a long gap; a joke only when it
// stays open for long; not talking all the time"). Pure: the stage (components/mascot/stage.tsx) keeps the time.

/** So long it is silent after each thing that matters, one after the other. */
const GAPS = [15_000, 30_000, 45_000] as const;
/** After that it speaks again only when the page has been looked at without a break for so long. */
export const ASIDE_MS = 180_000;
/** Everything was said once: what matters most again, seldom. */
const AGAIN_MS = 300_000;
/** Late is the one thing that cannot wait. */
const LATE_GAP = 4_000;
const LATE_ROUND = 45_000;
/** Away for so long: whoever comes back hears what matters once more. */
export const AWAY_MS = 600_000;

export interface Turn {
  /** Which line. */
  line: number;
  /** So long nothing is said after it. */
  gap: number;
}

/** The `n`th thing it says (0 first) of `all` lines, of which the first `main` matter. */
export function turnOf(n: number, main: number, all: number, late: boolean): Turn {
  const m = Math.max(1, Math.min(main, all));
  if (late) return { line: n % m, gap: n % m === m - 1 ? LATE_ROUND : LATE_GAP };
  const asides = Math.max(0, all - m);
  if (n < m) return { line: n, gap: n === m - 1 ? (asides ? ASIDE_MS : AGAIN_MS) : GAPS[Math.min(n, GAPS.length - 1)]! };
  // The asides one by one, then the first line of all, and so on.
  const at = (n - m) % (asides + 1);
  return { line: at < asides ? m + at : 0, gap: at < asides - 1 ? ASIDE_MS : AGAIN_MS };
}

/** What matters has changed while the page is open: from the first new line on. Null: nothing new. */
export function newFrom(before: readonly string[], now: readonly string[]): number | null {
  const at = now.findIndex((x) => !before.includes(x));
  return at < 0 ? null : at;
}
