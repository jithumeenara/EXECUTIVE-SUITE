// Which car a trip has, in names (UPDATE9, A). Pure. The rule that chose it: src/lib/day-cars.ts.
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt } from "@/i18n/format";

/** The columns of a trip the car is read from. */
export const CAR = {
  driver: { select: { name: true } },
  vehicle: { select: { name: true } },
  carChoice: { select: { kind: true, words: true } },
  rideLeg: { select: { pickupName: true, rideVehicle: true, pickupPerson: { select: { name: true } }, trip: { select: { programmeId: true } } } },
} as const;
interface Row {
  driver: { name: string } | null;
  vehicle: { name: string } | null;
  carChoice: { kind: string; words: string | null } | null;
  rideLeg: { pickupName: string | null; rideVehicle: string | null; pickupPerson: { name: string } | null; trip: { programmeId: string } | null } | null;
}

export interface Names {
  driver: string | null;
  car: string | null;
}
export interface TripCarView extends Names {
  /** "No car from us" was said. */
  none: boolean;
  /** Goes there by flight or train: the car that waits at the other end. */
  there: Names | null;
}
export const NO_VIEW: TripCarView = { driver: null, car: null, none: false, there: null };

export function carView(t: Row | null | undefined, programmeId: string): TripCarView {
  if (!t) return NO_VIEW;
  const ride = t.rideLeg && { driver: t.rideLeg.pickupPerson?.name ?? t.rideLeg.pickupName, car: t.rideLeg.rideVehicle };
  const own = t.rideLeg?.trip?.programmeId === programmeId;
  const none = t.carChoice?.kind === "none";
  if (ride && !own) return { ...ride, none, there: null };
  return { driver: t.driver?.name ?? null, car: t.vehicle?.name ?? t.carChoice?.words ?? null, none, there: ride };
}

/** "Rajan · Innova"; null when nothing is known. */
export const carNames = (c: Names): string | null => [c.driver, c.car].filter(Boolean).join(" · ") || null;

/** The same with what is said when there is none. */
export const carText = (t: Dictionary, c: TripCarView): string => carNames(c) ?? (c.none ? t.car.none : t.car.unknown);

/** By programme id, "From here: Rajan", only where the driver or the car is another one than at the programme before it. */
export function carChanges(t: Dictionary, day: readonly { id: string; private: boolean; car: TripCarView }[]): Map<string, string> {
  const out = new Map<string, string>();
  let was: Names | null = null;
  for (const p of day) {
    if (p.private) continue;
    if (carNames(p.car)) {
      if (was && (was.driver !== p.car.driver || was.car !== p.car.car)) {
        const other = [was.driver !== p.car.driver ? p.car.driver : null, was.car !== p.car.car ? p.car.car : null].filter(Boolean).join(" · ");
        out.set(p.id, fmt(t.car.fromHere, { who: other || carNames(p.car)! }));
      }
      was = p.car;
    }
    // Its own row says the car at the other end.
    if (p.car.there && carNames(p.car.there)) was = p.car.there;
  }
  return out;
}
