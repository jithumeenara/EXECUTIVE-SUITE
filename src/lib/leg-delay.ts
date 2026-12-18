// A leg that runs late, as somebody said it (delay minutes, or the time it arrived), and what that does
// to the legs after it (pure). Planned times are never changed: these are expected times only.
import type { TravelDefaults } from "./travel-defaults";

const MS_MIN = 60_000;
/** A car waiting at a station or airport waits at most this long for the walk out. */
export const PICKUP_WAIT_MIN = 30;

export interface LegForDelay {
  mode: string;
  departAt: Date;
  arriveAt: Date;
  delayMinutes: number;
  arrivedAt: Date | null;
}

/** Minutes needed between two legs: at the airport before a flight, at the station before a train. */
export function transferNeeded(prevMode: string | null, nextMode: string, d: Pick<TravelDefaults, "flightTransfer" | "trainTransfer">): number {
  if (!prevMode) return 0;
  if (nextMode === "FLIGHT") return d.flightTransfer;
  if (nextMode === "TRAIN") return d.trainTransfer;
  return 0;
}

/** Legs that leave sooner after the one before than the change needs (planned times). */
export function transferChecks(legs: Pick<LegForDelay, "mode" | "departAt" | "arriveAt">[], d: Pick<TravelDefaults, "flightTransfer" | "trainTransfer">) {
  const out: { index: number; have: number; needed: number }[] = [];
  for (let i = 1; i < legs.length; i++) {
    const needed = transferNeeded(legs[i - 1].mode, legs[i].mode, d);
    const have = Math.round((legs[i].departAt.getTime() - legs[i - 1].arriveAt.getTime()) / MS_MIN);
    if (needed > 0 && have < needed) out.push({ index: i, have, needed });
  }
  return out;
}

export interface LegTimes {
  expectedDepart: Date;
  expectedArrive: Date;
  /** Minutes later than planned at arrival (negative: arrived early). */
  shift: number;
  /** Minutes brought over from the legs before. */
  carried: number;
}

export function legTimes(legs: LegForDelay[], d: Pick<TravelDefaults, "flightTransfer" | "trainTransfer">): LegTimes[] {
  const out: LegTimes[] = [];
  legs.forEach((leg, i) => {
    let carried = 0;
    if (i > 0) {
      const prev = legs[i - 1];
      const gap = Math.max(0, (leg.departAt.getTime() - prev.arriveAt.getTime()) / MS_MIN);
      const needed = Math.min(gap, transferNeeded(prev.mode, leg.mode, d) || PICKUP_WAIT_MIN);
      const latest = leg.departAt.getTime() - needed * MS_MIN;
      carried = Math.max(0, Math.round((out[i - 1].expectedArrive.getTime() - latest) / MS_MIN));
    }
    const late = Math.max(leg.delayMinutes, carried);
    const expectedDepart = new Date(leg.departAt.getTime() + late * MS_MIN);
    const expectedArrive = leg.arrivedAt ?? new Date(leg.arriveAt.getTime() + late * MS_MIN);
    out.push({ expectedDepart, expectedArrive, shift: Math.round((expectedArrive.getTime() - leg.arriveAt.getTime()) / MS_MIN), carried });
  });
  return out;
}
