// "Arrived at the station / airport?" on Telegram (pure). Asked from a train's or flight's expected
// arrival until somebody answers; with no answer the Lead PAs and the Primary PA are told. The answer
// only records what people say (arrived, or how late): planned times never change.
import { formatTime } from "./time";
import { b, esc } from "./tg-html";
import { say, type TgLang } from "./tg-lang";

export const STATION_VERBS = ["in", "no", "l15", "l30"] as const;
export type StationVerb = (typeof STATION_VERBS)[number];

/** Asked for this long after the expected arrival, then the question is dropped. */
export const STATION_ASK_HOURS = 3;
const MS_MIN = 60_000;
const AIR_OR_RAIL = ["TRAIN", "FLIGHT"];

export interface StationLeg {
  mode: string;
  expectedArrive: Date;
  arrivedAt: Date | null;
  cancelled: boolean;
}

const open = (l: StationLeg) => AIR_OR_RAIL.includes(l.mode) && !l.arrivedAt && !l.cancelled;

export function stationDue(l: StationLeg, now: Date): boolean {
  const since = now.getTime() - l.expectedArrive.getTime();
  return open(l) && since >= 0 && since <= STATION_ASK_HOURS * 3600_000;
}

export function stationEscalationDue(l: StationLeg, now: Date, afterMinutes: number): boolean {
  const since = now.getTime() - l.expectedArrive.getTime();
  return open(l) && since >= afterMinutes * MS_MIN && since <= STATION_ASK_HOURS * 3600_000;
}

/** Minutes the answer adds to the leg's delay ("not yet" asks again ten minutes later). */
export const stationDelay = (v: StationVerb) => (v === "in" ? 0 : v === "no" ? 10 : v === "l15" ? 15 : 30);

/** The expected arrival as a short tag: minutes since 1970 in base 36. */
export const stationTag = (expected: Date) => Math.floor(expected.getTime() / MS_MIN).toString(36);


export function stationKeyboard(segmentId: string, expected: Date, lang: TgLang = "both") {
  const two = say(lang);
  const tag = stationTag(expected);
  const b = (text: string, v: StationVerb) => ({ text, callback_data: `s:${v}:${segmentId}:${tag}` });
  return {
    inline_keyboard: [
      [b(`✅ ${two("എത്തി", "Arrived")}`, "in"), b(`⏳ ${two("ഇല്ല", "Not yet")}`, "no")],
      [b(two("+15 വൈകും", "+15 late"), "l15"), b(two("+30 വൈകും", "+30 late"), "l30")],
    ],
  };
}

/** Names, places and the train or flight number only: never phones, PNRs or seats. */
export function stationText(q: { mode: string; reference: string | null; toPlace: string; executive: string; expected: Date; late: number }, lang: TgLang = "both"): string {
  const two = say(lang);
  const flight = q.mode === "FLIGHT";
  const what = flight ? two("വിമാനം", "Flight") : two("ട്രെയിൻ", "Train");
  const line = `${flight ? "✈️" : "🚆"} ${what}${q.reference ? ` ${b(q.reference)}` : ""} → ${esc(q.toPlace)}`;
  const time = `🕐 ${two("പ്രതീക്ഷിച്ച സമയം", "Expected")} ${b(formatTime(q.expected))}${q.late > 0 ? ` (${two(`${q.late} മിനിറ്റ് വൈകി`, `${q.late} min late`)})` : ""}`;
  return [`❓ ${b(two(`${q.toPlace}-ൽ എത്തിയോ?`, "Arrived?"))}`, line, `👤 ${esc(q.executive)}`, time].join("\n");
}

/**
 * A staff chat that may be asked, and answer, about this leg: it is theirs to pick up, or they are with
 * the executive then (`there`). A trip to or from a private programme (`seenBy`, the staff rows given
 * it; null = not private): only those, and the driver who picks up.
 */
export function stationMay(
  who: { driverId: string; executiveIds: string[] | null; mayMark: boolean },
  leg: { executiveId: string; pickupDrivers: string[]; seenBy: string[] | null },
  there: ReadonlySet<string>,
): boolean {
  if (!who.mayMark || (who.executiveIds !== null && !who.executiveIds.includes(leg.executiveId))) return false;
  if (leg.pickupDrivers.includes(who.driverId)) return true;
  return there.has(who.driverId) && (leg.seenBy === null || leg.seenBy.includes(who.driverId));
}
