// In which state a day was, or will be (owner, 25 Dec 2026). Pure. Taken from what is on the
// schedule: the places of programmes, where flights and trains arrive, the night's stay, "now in …"
// said by the office, and Parliament days. Never from a private programme.
import type { StateCode } from "./state-names";

/** A state, "PARL": the Parliament building in Delhi, or "ASM": the legislative assembly of Kerala. */
export type Spot = StateCode | "PARL" | "ASM";
/** The state a house sits in: the two are one, and the house is shown. */
const HOUSE_IN: Partial<Record<Spot, Spot>> = { PARL: "DL", ASM: "KL" };
export interface DayState {
  /** In the order of the day, each once. */
  spots: Spot[];
  /** Marked by hand as a Parliament day. */
  parliament: boolean;
}
export interface SeenAt {
  day: string;
  /** Where in the day it stands. */
  at: number;
  spot: Spot;
}

export function dayStatesOf(seen: readonly SeenAt[], parliamentDays: ReadonlySet<string>, delhi: boolean): Map<string, DayState> {
  const out = new Map<string, DayState>();
  for (const day of delhi ? parliamentDays : []) out.set(day, { spots: ["PARL"], parliament: true });
  for (const s of [...seen].sort((a, b) => a.at - b.at)) {
    // A member of the assembly is never shown Delhi.
    if (!delhi && (s.spot === "DL" || s.spot === "PARL")) continue;
    const d = out.get(s.day) ?? { spots: [], parliament: false };
    const state = HOUSE_IN[s.spot];
    if (state && d.spots.includes(state)) d.spots = d.spots.map((x) => (x === state ? s.spot : x));
    else if (!d.spots.includes(s.spot) && !d.spots.some((x) => HOUSE_IN[x] === s.spot)) d.spots.push(s.spot);
    out.set(s.day, d);
  }
  return out;
}

/** The one picture a small date has room for: the house, else the last state away from home, else the last. */
export const mainSpot = (spots: readonly Spot[]): Spot | null => (spots.find((s) => HOUSE_IN[s]) ?? (spots.findLast((s) => s !== "KL") ?? spots.at(-1)) ?? null);
export const inDelhi = (d: DayState | undefined) => !!d && d.spots.some((s) => s === "DL" || s === "PARL");

/** Saturday or Sunday: a Parliament session leaves them out. */
export const isWeekend = (key: string) => [0, 6].includes(new Date(`${key}T00:00:00Z`).getUTCDay());
