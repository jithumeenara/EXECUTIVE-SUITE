// What is true now about flights and trains (update 7): a ticket, the vehicle there, web check-in, the office
// that has to know, when to leave, a new time, landed. Pure: the server reads the rows (journey-alerts.ts).
// Sent from the tickets themselves, so a changed or called-off one closes its messages by itself.
import { ANSWER_FOR_MS, at, type Due, type Facts } from "./alert-due";
import { EVENING, MORNING } from "./alerts";
import type { RideState } from "./journey-rules";
import { istDateKey } from "./time";
import { addDays } from "./work-rules";

const MIN = 60_000;
/** A ticket still being typed: nobody is told before it has been left alone for so long. */
const SETTLED = 5 * MIN;
const minute = (d: Date) => d.toISOString().slice(0, 16);
/** A flight may be hours late: "landed?" stays worth answering for so long. */
const LAND_HOURS = 14;
export const landedYetKey = (legId: string, arrivesAt: Date) => `landedYet:${legId}:${minute(arrivesAt)}`;

/** A home or office at one end, with somebody in charge. */
export interface EndBase {
  id: string;
  name: string;
}
export interface DueLeg {
  id: string;
  mode: "flight" | "train";
  carrier: string | null;
  from: string;
  to: string;
  departsAt: Date;
  arrivesAt: Date;
  /** The time on the ticket was changed since. */
  newTime: boolean;
  /** Its photo and number are not told; who comes for them there is. */
  driver: string | null;
  wait: string | null;
  boarded: boolean;
  landed: boolean;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  ride: RideState;
  /** Sent in through the link and not yet looked at: that link and when. */
  sentIn: { id: string; at: Date } | null;
  /** Our own office there arranges the vehicle. */
  rideByOffice: boolean;
  /** Another flight or train follows within hours: nobody picks up in between. */
  goesOn: boolean;
  /** Another one brought them here just before: nobody leaves for it by road. */
  change: boolean;
  /** It goes to a programme that asks "left yet?" itself. */
  asked: boolean;
  /** They have left for it, or are at that programme already. */
  gone: boolean;
  arrived: boolean;
  /** When to leave for the station; without the road, when to be there. */
  leaveBy: Date | null;
  beBy: Date;
  /** It fits its programme no longer: null = it does, "" = it belongs to none now, else that programme's day. */
  moved: string | null;
  comesTo: EndBase | null;
  leavesFrom: EndBase | null;
  /** When the offices were told about this very time (`officeKey`). */
  told: ReadonlyMap<string, Date>;
}
/** The message for the person in charge of a home or office, once for each time of the ticket. */
export const officeKey = (what: "coming" | "leaving", legId: string, baseId: string, when: Date) => `journey:${what}:${legId}:${baseId}:${minute(when)}`;

/** For a way back: "left from there" is leaving for the station only when it was about time to. Leaving a sitting the evening before is not. */
export const leftForStation = (overAt: Date | null, leave: Date, lead: number): boolean => overAt !== null && overAt.getTime() >= leave.getTime() - lead * MIN;

/** Days before the arrival day that "nobody picks up yet" is said, and at what time. */
const RIDE_ROUNDS = [
  { days: 1, time: EVENING },
  { days: 2, time: MORNING },
] as const;

export function dueForLeg(l: DueLeg, now: Date, lead: number): Due[] {
  const out: Due[] = [];
  const facts: Facts = { legId: l.id, mode: l.mode, carrier: l.carrier, from: l.from, to: l.to, departs: l.departsAt.toISOString(), arrives: l.arrivesAt.toISOString() };
  const say = (kind: "journey" | "journeyNow", what: string, key: string, sendFrom: Date, expiresAt: Date, more: Facts = {}, fresh = true) => {
    if (now >= sendFrom && now < expiresAt) out.push({ key: `${kind}:${what}:${l.id}:${key}`, kind, facts: { what, ...facts, ...more }, sendFrom, expiresAt, fresh });
  };
  // Just changed: no new message yet, but one that waits stays. Closed, it would never come back.
  const once = (kind: "journey" | "journeyNow", what: string, key: string, from: Date, expiresAt: Date, more: Facts = {}) => say(kind, what, key, from > now ? now : from, expiresAt, more, now >= from);
  const settled = new Date(l.updatedAt.getTime() + SETTLED);
  const near = (what: string, b: EndBase) => ({ baseId: b.id, base: b.name || null, what });
  if (l.cancelledAt) {
    // Called off while it was still being typed: nobody has heard of it.
    if (l.cancelledAt.getTime() - l.createdAt.getTime() < SETTLED) return out;
    const until = new Date(Math.min(l.departsAt.getTime(), l.cancelledAt.getTime() + 24 * 60 * MIN));
    for (const b of new Map([l.comesTo, l.leavesFrom].flatMap((x) => (x ? [[x.id, x] as const] : []))).values()) once("journey", "off", b.id, settled, until, near("off", b));
    return out;
  }
  if (l.landed) return out;

  // The people of the offices at both ends, once for each time of the ticket.
  for (const [what, b, when] of [["coming", l.comesTo, l.arrivesAt], ["leaving", l.leavesFrom, l.departsAt]] as const) {
    if (!b) continue;
    once("journey", what, `${b.id}:${minute(when)}`, settled, l.departsAt, near(what, b));
    // Once more the evening before, when it was told long ago.
    const eve = at(addDays(istDateKey(when), -1), EVENING);
    const told = l.told.get(officeKey(what, l.id, b.id, when));
    say("journey", what, `${b.id}:${minute(when)}:eve`, eve, l.departsAt, near(what, b), !!told && told.getTime() < eve.getTime() - 12 * 60 * MIN && now >= settled);
  }
  if (l.moved !== null) once("journey", "moved", `${minute(l.departsAt)}:${l.moved}`, settled, l.departsAt, { now: l.moved || null });

  const leaves = istDateKey(l.departsAt);
  if (l.mode === "flight") say("journey", "checkin", minute(l.departsAt), at(addDays(leaves, -1), "10:00"), new Date(l.departsAt.getTime() - 120 * MIN));
  if (l.sentIn) say("journey", "rideSent", l.sentIn.id, l.sentIn.at, l.arrivesAt);
  else if (!l.goesOn && (l.ride === "none" || l.ride === "asked")) {
    const day = istDateKey(l.arrivesAt);
    const round = RIDE_ROUNDS.find((r) => now >= at(addDays(day, -r.days), r.time));
    if (round) say("journey", "noRide", `${day}:${round.days}`, at(addDays(day, -round.days), round.time), l.arrivesAt, { asked: l.ride === "asked", ...(l.rideByOffice && l.comesTo ? near("noRide", l.comesTo) : {}) });
  }

  if (l.newTime && l.departsAt.getTime() - now.getTime() < 48 * 60 * MIN) once("journeyNow", "newTime", `${minute(l.departsAt)}:${minute(l.arrivesAt)}`, new Date(l.updatedAt.getTime() + 2 * MIN), l.arrivesAt, { leaveBy: l.leaveBy?.toISOString() ?? null });
  if (!l.boarded && !l.gone && !l.change) {
    const leave = l.leaveBy ?? l.beBy;
    if (!l.asked) say("journeyNow", "leave", minute(l.departsAt), new Date(leave.getTime() - lead * MIN), l.departsAt, { leaveBy: l.leaveBy?.toISOString() ?? null, beBy: l.beBy.toISOString() });
    // Half of the time at the station is used up and nobody said they left.
    else if (l.leaveBy) say("journeyNow", "miss", minute(l.departsAt), new Date(l.leaveBy.getTime() + (l.departsAt.getTime() - l.beBy.getTime()) / 2), l.departsAt, { leaveBy: l.leaveBy.toISOString() });
  }

  if (!l.arrived) {
    const ask = new Date(l.arrivesAt.getTime() + 5 * MIN);
    // True for longer than one question lasts: "so much longer" may ask again.
    if (now >= ask && now.getTime() < ask.getTime() + LAND_HOURS * 60 * MIN) out.push({ key: landedYetKey(l.id, l.arrivesAt), kind: "landedYet", facts: { ...facts, driver: l.driver, wait: l.wait }, sendFrom: ask, expiresAt: new Date(ask.getTime() + ANSWER_FOR_MS), fresh: now.getTime() < ask.getTime() + 60 * MIN });
  }
  return out;
}

/** Days in Parliament one after another, a weekend between them included. */
export interface DueVisit {
  firstId: string;
  lastId: string;
  firstDay: string;
  lastDay: string;
  /** When the newest of its days was added: a form just closed is not asked about at once. */
  addedAt: Date;
  hasOut: boolean;
  hasBack: boolean;
  /** Saturdays inside it with nothing said about them, and the sitting day before. */
  weekends: { saturday: string; beforeId: string }[];
}
/** Messages of the office that "not needed" (or "that is right") answers. */
const ASKS = new Set(["noTicketOut", "noTicketBack", "weekend", "noRide", "moved"]);
export const asksOffice = (f: Facts) => ASKS.has(String(f.what));
/** Messages for the person in charge of a home or office only. */
const FOR_BASE = new Set(["coming", "leaving", "off"]);
export const forBase = (f: Facts) => FOR_BASE.has(String(f.what));

const OUT_DAYS = [1, 3, 7, 14] as const;
const BACK_DAYS = [0, 2, 5] as const;
const WEEKEND_DAYS = [1, 4] as const;
export const wayKey = (way: "out" | "back", day: string) => `way:${way}:${day}`;
export const weekendKey = (saturday: string) => `weekend:${saturday}`;
/** What "not needed" is remembered under, for the facts of a message. */
export const noteKeyOf = (f: Facts): string | null =>
  f.what === "noTicketOut" ? wayKey("out", String(f.day)) : f.what === "noTicketBack" ? wayKey("back", String(f.day)) : f.what === "weekend" ? weekendKey(String(f.day)) : f.what === "moved" ? `moved:${String(f.legId)}:${f.now ?? ""}` : null;

/** "No ticket yet": the way there, the way back and the weekend between, until one is added or "not needed". */
export function dueForVisit(v: DueVisit, notes: ReadonlySet<string>, now: Date): Due[] {
  const today = istDateKey(now);
  const out: Due[] = [];
  const ask = (what: string, day: string, rounds: readonly number[], programmeId: string, note: string) => {
    const before = rounds.find((n) => today >= addDays(day, -n));
    if (before === undefined || today > day || notes.has(note)) return;
    const sendFrom = at(addDays(day, -before), MORNING);
    if (now < sendFrom) return;
    out.push({ key: `journey:${what}:${day}:${before}`, kind: "journey", facts: { what, day, programmeId, firstDay: v.firstDay, lastDay: v.lastDay }, sendFrom, expiresAt: at(addDays(day, 1), "00:00"), fresh: now.getTime() > v.addedAt.getTime() + 60 * MIN });
  };
  if (!v.hasOut) ask("noTicketOut", v.firstDay, OUT_DAYS, v.firstId, wayKey("out", v.firstDay));
  if (!v.hasBack) ask("noTicketBack", v.lastDay, BACK_DAYS, v.lastId, wayKey("back", v.lastDay));
  for (const w of v.weekends) ask("weekend", w.saturday, WEEKEND_DAYS, w.beforeId, weekendKey(w.saturday));
  return out;
}
