// Travel defaults the Global Administrator sets in System configuration → Travel (pure).
// A saved value outside its range is ignored, so a typing slip never breaks the day's checks.

export interface TravelDefaults {
  /** Minutes before a flight leaves that the executive must be at the airport (check-in). */
  flightTransfer: number;
  /** Minutes before a train leaves that the executive must be at the station. */
  trainTransfer: number;
  /** Length of a new programme when nothing else is said. */
  programmeMinutes: number;
  /** Buffer before each programme for a newly added executive. */
  bufferMinutes: number;
  /** A programme not marked started this long after its start tells the Lead PAs and the Primary PA. */
  escalateMinutes: number;
  /** Nobody answered "Arrived at the station?" this long: the Lead PAs and the Primary PA are told. */
  stationEscalateMinutes: number;
}

export const TRAVEL_DEFAULTS: TravelDefaults = { flightTransfer: 90, trainTransfer: 20, programmeMinutes: 60, bufferMinutes: 15, escalateMinutes: 30, stationEscalateMinutes: 10 };

/** The lengths the Add popup offers (src/lib/quick-add.ts QUICK_LENGTHS). */
const PROGRAMME_LENGTHS: number[] = [30, 60, 90, 120, 180, 240];

/** Setting key, field, smallest and largest value. */
export const TRAVEL_SETTING_KEYS = [
  ["travel.flightTransfer", "flightTransfer", 30, 300],
  ["travel.trainTransfer", "trainTransfer", 0, 120],
  ["programme.defaultMinutes", "programmeMinutes", 15, 480],
  ["travel.defaultBuffer", "bufferMinutes", 0, 120],
  ["escalation.minutes", "escalateMinutes", 10, 120],
  ["travel.stationEscalate", "stationEscalateMinutes", 5, 60],
] as const satisfies readonly (readonly [string, keyof TravelDefaults, number, number])[];

export function travelDefaults(saved: Record<string, string | null | undefined>): TravelDefaults {
  const out = { ...TRAVEL_DEFAULTS };
  for (const [key, field, min, max] of TRAVEL_SETTING_KEYS) {
    const raw = saved[key]?.trim();
    const n = raw && /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
    if (Number.isInteger(n) && n >= min && n <= max && (field !== "programmeMinutes" || PROGRAMME_LENGTHS.includes(n))) out[field] = n;
  }
  return out;
}
