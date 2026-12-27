// Which car and driver a programme's travel has (owner, 27 Dec 2026; UPDATE9, A). Pure: the server reads the
// rows, this decides, `settleCars` writes it down. Worked out again each time, so a programme that is called
// off or a ticket that changes never leaves a wrong driver behind.
import { haversineKm, type Point } from "./travel-estimate";

export type ChoiceKind = "list" | "other" | "none" | "usual";
export interface CarChoice {
  id: string;
  /** Where it was chosen; null: for the day. */
  programmeId: string | null;
  fromAt: Date;
  untilAt: Date;
  away: boolean;
  onlyHere: boolean;
  kind: ChoiceKind;
  driverId: string | null;
  vehicleId: string | null;
  createdAt: Date;
}

export interface RideLeg {
  id: string;
  departsAt: Date;
  arrivesAt: Date;
  from: Point | null;
  to: Point | null;
  fromText: string;
  toText: string;
  /** Of a private programme: nothing is said of what comes after it. */
  secret: boolean;
  /** The programme whose trip it hangs on. */
  programmeId: string | null;
  ride: { /** Somebody or something was written down for it. */ given: boolean; whole: boolean; personId: string | null };
}

export interface CarStop {
  id: string;
  /** The IST day. */
  day: string;
  /** When they have to be there. */
  at: Date;
  private: boolean;
  point: Point | null;
}

/** What is written on the trip. */
export interface TripCar {
  driverId: string | null;
  vehicleId: string | null;
  carChoiceId: string | null;
  rideLegId: string | null;
}
/** `away`: the drive starts there, not at home. */
export interface Drive extends TripCar {
  away: boolean;
}
export const NO_CAR: TripCar = { driverId: null, vehicleId: null, carChoiceId: null, rideLegId: null };
export const sameCar = (a: TripCar, b: TripCar) => a.driverId === b.driverId && a.vehicleId === b.vehicleId && a.carChoiceId === b.carChoiceId && a.rideLegId === b.rideLegId;

const DAY = 86_400_000;
/** So near home a flight or train brings them back; the car from home fetches them. */
const HOME_KM = 150;
/** As the crow flies: nobody goes there by the car from home, a ticket is still missing. */
const TOO_FAR_KM = 600;

const named = (s: string) => s.trim().toLocaleLowerCase();

/** Where they are after a flight or train: at home, or away by that one. */
type Side = { away: RideLeg; /** The station the stay was begun from. */ from: { point: Point | null; text: string } } | null;

/** Home again: nearer home than it left and near enough, or at the station they left from. */
export function homeward(leg: Pick<RideLeg, "from" | "to" | "toText">, side: Side, home: Point | null): boolean {
  if (side && (named(leg.toText) === named(side.from.text) || (leg.to && side.from.point && haversineKm(leg.to, side.from.point) < 5))) return true;
  if (!home || !leg.to || !leg.from) return false;
  const [left, there] = [haversineKm(leg.from, home), haversineKm(leg.to, home)];
  return there < left && there <= HOME_KM;
}

export interface Usable {
  driver: (id: string) => boolean;
  vehicle: (id: string) => boolean;
}

/** One of a single day comes before a stand-in "until a date"; then the newest. */
function newest(choices: readonly CarChoice[], stop: CarStop, away: boolean, stops: ReadonlyMap<string, CarStop>, ok: Usable): CarChoice | null {
  const day = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const from = (c: CarChoice) => {
    const p = c.programmeId ? stops.get(c.programmeId) : undefined;
    return p && p.day === day(c.fromAt) ? p.at : c.fromAt;
  };
  const single = (c: CarChoice) => c.untilAt.getTime() - c.fromAt.getTime() <= DAY;
  return choices.reduce<CarChoice | null>((best, c) => {
    if (c.onlyHere || c.away !== away || from(c) > stop.at || c.untilAt <= stop.at || !usable(c, ok)) return best;
    if (!best || single(c) !== single(best)) return !best || single(c) ? c : best;
    return c.createdAt > best.createdAt || (+c.createdAt === +best.createdAt && c.id > best.id) ? c : best;
  }, null);
}
const usable = (c: CarChoice, ok: Usable) => (c.driverId === null || ok.driver(c.driverId)) && (c.vehicleId === null || ok.vehicle(c.vehicleId));

/** The car and driver of every programme, in the order of time. `legs`: flights and trains that were not called off. */
export function carsOf(input: { stops: readonly CarStop[]; legs: readonly RideLeg[]; choices: readonly CarChoice[]; usual: { vehicleId: string | null; driverId: string | null }; home: Point | null; ok: Usable }): Map<string, Drive> {
  const { choices, usual, home, ok } = input;
  const out = new Map<string, Drive>();
  const stops = [...input.stops].sort((a, b) => +a.at - +b.at || (a.id < b.id ? -1 : 1));
  const byId = new Map(stops.map((s) => [s.id, s]));
  const legs = [...input.legs].sort((a, b) => +a.departsAt - +b.departsAt);
  const dayOf = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const usualCar: TripCar = { ...NO_CAR, driverId: usual.driverId && ok.driver(usual.driverId) ? usual.driverId : null, vehicleId: usual.vehicleId && ok.vehicle(usual.vehicleId) ? usual.vehicleId : null };

  let side = null as Side;
  /** The ticket's car brings them only to the first programme there. */
  let first = true;
  let next = 0;
  const pass = (l: RideLeg) => {
    if (homeward(l, side, home)) side = null;
    else side = { away: l, from: side?.from ?? { point: l.from, text: l.fromText } };
    first = true;
  };
  /** "As usual" takes what would be there without any choice. */
  const chosen = (c: CarChoice, plain: TripCar): TripCar => (c.kind === "usual" ? { ...plain, carChoiceId: c.id } : { ...NO_CAR, driverId: c.driverId, vehicleId: c.vehicleId, carChoiceId: c.id });

  for (const s of stops) {
    // The drive to the station belongs to where they are before its own flight or train.
    let start: Side | undefined;
    while (next < legs.length && legs[next].departsAt < s.at) {
      if (start === undefined && legs[next].programmeId === s.id) start = side;
      pass(legs[next++]);
    }
    const here: Side = side;
    if (here && !s.private) {
      // Seen nearer home than the place they flew to: they came back some way nobody entered.
      const nearer = home && s.point && here.away.to ? haversineKm(s.point, home) < haversineKm(s.point, here.away.to) : false;
      if (nearer || (!home && s.day !== dayOf(here.away.arrivesAt))) side = null;
    }
    const own = choices.filter((c) => c.onlyHere && c.programmeId === s.id && dayOf(c.fromAt) === s.day && usable(c, ok)).reduce<CarChoice | null>((m, c) => (!m || c.createdAt >= m.createdAt ? c : m), null);
    const arrives = side as Side;
    const at = start === undefined ? arrives : start;
    // With a ticket of its own the car there is said beside the one to the station.
    const leg = arrives && !arrives.away.secret && arrives.away.ride.given && (arrives.away.ride.whole || first) ? arrives.away : null;
    const ride = start !== undefined && leg ? leg.id : null;
    const put = (c: TripCar) => out.set(s.id, { ...c, rideLegId: c.rideLegId ?? ride, away: at !== null });
    if (arrives && !s.private) first = false;

    let plain: TripCar = usualCar;
    if (at) {
      const by = at === arrives ? leg : at.away.secret || !at.away.ride.given || !at.away.ride.whole ? null : at.away;
      plain = by ? { ...NO_CAR, driverId: by.ride.personId && ok.driver(by.ride.personId) ? by.ride.personId : null, rideLegId: by.id } : NO_CAR;
    } else if (start === undefined && home && s.point && haversineKm(home, s.point) >= TOO_FAR_KM) plain = NO_CAR;
    if (own) put(chosen(own, plain));
    else if (s.private) out.set(s.id, { ...NO_CAR, away: at !== null });
    else {
      const c = newest(choices, s, at !== null, byId, ok);
      put(c ? chosen(c, plain) : plain);
    }
  }
  return out;
}

/** The car at home fetches them after this flight or train: nothing is missing there. */
export function fetchedFromHome(legs: readonly RideLeg[], id: string, home: Point | null): boolean {
  let side = null as Side;
  for (const l of [...legs].sort((a, b) => +a.departsAt - +b.departsAt)) {
    const back = homeward(l, side, home);
    if (l.id === id) return back;
    side = back ? null : { away: l, from: side?.from ?? { point: l.from, text: l.fromText } };
  }
  return false;
}
