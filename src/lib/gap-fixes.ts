// Ways to fix two programmes that do not fit (pure). Only offered: each opens the normal form with the
// time filled in, and nothing changes until somebody saves it there (a confirmed programme still goes
// through approval). AI or code never moves an official time by itself.
import { effectiveEnd, type Gap, type PlanProgramme } from "./conflicts";
import { istDateKey } from "./time";

const MS_MIN = 60_000;
/** A drive this long or longer: a train or flight may be quicker. */
export const LONG_DRIVE_MIN = 180;
/** A programme is never offered shorter than this. */
const SHORTEST_MIN = 15;

export type GapFix =
  | { kind: "move"; programmeId: string; start: Date; end: Date }
  | { kind: "shorten"; programmeId: string; start: Date; end: Date }
  | { kind: "mode" };

type Times = Pick<PlanProgramme, "id" | "start" | "officialEnd" | "expectedEnd">;

export function gapFixes(gap: Pick<Gap, "availableMinutes" | "travelMinutes" | "breakMinutes" | "bufferMinutes" | "journeyId">, a: Times, b: Times): GapFix[] {
  const short = (gap.travelMinutes ?? 0) + gap.breakMinutes + gap.bufferMinutes - gap.availableMinutes;
  if (short <= 0) return [];
  const shift = Math.ceil(short / 5) * 5;
  const out: GapFix[] = [];

  const start = new Date(b.start.getTime() + shift * MS_MIN);
  const end = new Date(b.officialEnd.getTime() + shift * MS_MIN);
  const day = istDateKey(b.start);
  if (istDateKey(start) === day && istDateKey(new Date(end.getTime() - 1)) === day) out.push({ kind: "move", programmeId: b.id, start, end });

  // Running over already: ending it sooner on paper would not make it end sooner.
  if (!a.expectedEnd) {
    const sooner = new Date(effectiveEnd(a).getTime() - shift * MS_MIN);
    if (sooner.getTime() - a.start.getTime() >= SHORTEST_MIN * MS_MIN) out.push({ kind: "shorten", programmeId: a.id, start: a.start, end: sooner });
  }

  if (!gap.journeyId && (gap.travelMinutes ?? 0) >= LONG_DRIVE_MIN) out.push({ kind: "mode" });
  return out;
}
