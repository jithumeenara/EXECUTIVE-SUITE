// What staff get on Telegram (pure): the day sheet of the people who go along, and the message of a
// trip with its "Departed" / "Arrived" button, and "is it over?" when a programme ends. Times, places and names only: no phone numbers, no
// booking numbers and no notes. Both languages in one message: staff without a login have chosen none.
import { shortDay } from "@/i18n/dates";
import { directionsUrl } from "./labels";
import { liveHint } from "./live-location";
import { say, type TgLang } from "./tg-lang";
import { oneLine } from "./schedule-alerts";
import { dayAllowed, type StaffAccessView } from "./staff-access";
import { TELEGRAM_MAX, programmeButton, type InlineButton, type InlineKeyboard, type TripEnd } from "./telegram-format";
import { formatTime, istDateKey, parseISTDateTime } from "./time";
import { b, esc, fitLines } from "./tg-html";
import { executiveLabel } from "@/lib/executive-label";

/** Words in the person's language (src/lib/tg-lang.ts); the builders default to both. */
type Say = (ml: string, en: string) => string;

/** Whose chat it is, and the limits of their login (null: no login, or they work as a PA). */
export interface StaffReach {
  driverId: string;
  staff: StaffAccessView | null;
  /** Executives their login may see; null: every executive (staff without a login: the office chooses the day). */
  executiveIds: string[] | null;
}

export type Off = "cancelled" | "postponed" | null;

export interface DayProgramme {
  id: string;
  executiveId: string;
  start: Date;
  end: Date;
  title: string;
  venue: string | null;
  off: Off;
  /** A private programme: the staff rows that see it (src/server/programme-privacy.ts). Missing = everybody. */
  seenBy?: string[] | null;
}

export interface DayLeg {
  id: string;
  executiveId: string;
  driverId: string | null;
  start: Date;
  end: Date;
  mode: string;
  from: string;
  to: string;
  /** Train or flight number. */
  reference: string | null;
  driver: string | null;
  vehicle: string | null;
  pickup: string | null;
  off: Off;
  /** A trip to or from a private programme: the staff rows that see it. Missing = everybody. Its driver always does. */
  seenBy?: string[] | null;
}

/** Everything of one IST day that the sheets are made from. */
export interface DayData {
  executives: { id: string; name: string; designation?: string | null }[];
  people: { executiveId: string; driverId: string; from: Date | null; until: Date | null }[];
  programmes: DayProgramme[];
  legs: DayLeg[];
}

export type SheetItem = ({ kind: "programme" } & Omit<DayProgramme, "executiveId">) | ({ kind: "leg"; mine: boolean } & Omit<DayLeg, "executiveId" | "driverId">);

export interface SheetSection {
  executive: string;
  from: Date | null;
  until: Date | null;
  items: SheetItem[];
}

/**
 * One person's day. Put on an executive's day: that day's programmes and trips within their time.
 * Only driving: their own trips and nothing else. A login's own limits count here too, so Telegram
 * never shows more than the app would.
 */
export function daySheet(who: StaffReach, date: string, today: string, day: DayData): SheetSection[] {
  if (who.staff && !dayAllowed(who.staff, today, date)) return [];
  const out: SheetSection[] = [];
  for (const e of day.executives) {
    if (who.executiveIds !== null && !who.executiveIds.includes(e.id)) continue;
    const on = day.people.find((p) => p.executiveId === e.id && p.driverId === who.driverId) ?? null;
    const within = (x: { start: Date; end: Date }) => on !== null && (!on.until || x.start < on.until) && (!on.from || x.end > on.from);
    const items: SheetItem[] = [];
    for (const p of day.programmes) {
      if (p.seenBy && !p.seenBy.includes(who.driverId)) continue;
      if (p.executiveId === e.id && within(p)) items.push({ kind: "programme", id: p.id, start: p.start, end: p.end, title: p.title, venue: p.venue, off: p.off });
    }
    for (const l of day.legs) {
      if (l.executiveId !== e.id) continue;
      const mine = l.driverId === who.driverId;
      if (!mine && (!within(l) || who.staff?.travel === "OWN" || (l.seenBy && !l.seenBy.includes(who.driverId)))) continue;
      items.push({ kind: "leg", mine, id: l.id, start: l.start, end: l.end, mode: l.mode, from: l.from, to: l.to, reference: l.reference, driver: mine ? null : l.driver, vehicle: l.vehicle, pickup: l.pickup, off: l.off });
    }
    if (items.length === 0 && !on) continue;
    items.sort((a, b) => a.start.getTime() - b.start.getTime() || a.end.getTime() - b.end.getTime() || a.id.localeCompare(b.id));
    out.push({ executive: executiveLabel(e), from: on?.from ?? null, until: on?.until ?? null, items });
  }
  return out;
}

/** Something is still going to happen (a first sheet about a day that is over helps nobody). */
export const stillToCome = (sections: SheetSection[], now: Date) => sections.some((s) => s.items.some((i) => i.off === null && i.end > now));

const CAR = ["ROAD_OWN_CAR", "ROAD_ARRANGED_CAR"];
const icon = (mode: string) => (mode === "TRAIN" ? "🚆" : mode === "FLIGHT" ? "✈️" : "🚗");
/** What people typed: one line, escaped for Telegram's HTML. */
const line = (v: string | null | undefined) => (v ? esc(oneLine(v).slice(0, 200)) : "");
const span = (x: Date, y: Date) => `${formatTime(x)}–${formatTime(y)}`;
const when = (x: Date, y: Date) => b(span(x, y));

function window(from: Date | null, until: Date | null, two: Say): string {
  if (from && until) return ` (${span(from, until)})`;
  if (from) return ` (${two(`${formatTime(from)} മുതൽ`, `from ${formatTime(from)}`)})`;
  if (until) return ` (${two(`${formatTime(until)} വരെ`, `until ${formatTime(until)}`)})`;
  return "";
}

const offWords = (two: Say) => ({ cancelled: `❌ ${two("റദ്ദാക്കി", "Cancelled")}`, postponed: `❌ ${two("മാറ്റിവച്ചു", "Postponed")}` });

function itemLines(i: SheetItem, two: Say): string[] {
  const OFF = offWords(two);
  if (i.kind === "programme") return [`📍 ${when(i.start, i.end)}  ${line(i.title)}`, i.off ? OFF[i.off] : line(i.venue)];
  return [
    `${icon(i.mode)} ${when(i.start, i.end)}  ${line(i.from)} → ${line(i.to)}`,
    i.off ? OFF[i.off] : "",
    i.mine && !i.off ? b(two("നിങ്ങൾ ഓടിക്കും", "You drive")) : "",
    i.off ? "" : [line(i.reference), line(i.vehicle)].filter(Boolean).join(" · "),
    i.driver && !i.off ? `${two("ഡ്രൈവർ", "Driver")}: ${line(i.driver)}` : "",
    i.pickup && !i.off ? `${two("കയറുന്ന സ്ഥലം", "Pickup")}: ${line(i.pickup)}` : "",
  ];
}

const noon = (key: string) => parseISTDateTime(`${key}T12:00`)!;

/** The sheet (HTML). `changed`: they already have an older one for this day. */
export function sheetText(date: string, today: string, sections: SheetSection[], changed: boolean, lang: TgLang = "both"): string {
  const two = say(lang);
  const [ml, en] = date === today ? ["ഇന്ന്", "Today"] : ["നാളെ", "Tomorrow"];
  const out = [...(changed ? [`🔁 ${b(two("മാറ്റമുണ്ട്", "Changed"))}`] : []), `📅 ${b(two(`${ml}, ${shortDay(noon(date), "ml")}`, `${en}, ${shortDay(noon(date), "en")}`))}`];
  if (sections.every((s) => s.items.length === 0)) out.push("", two("നിങ്ങൾക്ക് ഈ ദിവസം ഒന്നുമില്ല.", "Nothing for you on this day."));
  else {
    for (const s of sections) {
      if (s.items.length === 0) continue;
      out.push("", `👤 <b>${line(s.executive)}</b>${window(s.from, s.until, two)}`);
      for (const i of s.items) {
        const [first, ...rest] = itemLines(i, two);
        out.push(first, ...rest.filter(Boolean).map((r) => `   ${r}`));
      }
    }
  }
  return fitLines(out, TELEGRAM_MAX, "…");
}

/** The same sheet gives the same text: compared with the last one sent, so only a real change is sent. */
export const sheetKey = (sections: SheetSection[]) => JSON.stringify(sections.filter((s) => s.items.length > 0));

/** An office edit goes out once the day has stayed the same for this long: one message for several edits. */
export const SETTLE_MIN = 5;

/**
 * May the first sheet for this day go out now? Tomorrow's from the evening time, today's from the
 * morning time (people added during the day). Changes to a sheet already sent go out at any hour.
 */
export function firstSheetDue(date: string, today: string, minuteOfDay: number, times: { morning: number | null; evening: number | null }): boolean {
  const from = date === today ? times.morning : times.evening;
  return from !== null && minuteOfDay >= from;
}

/** A trip's message goes out from `lead` minutes before it leaves; a late worker still sends it for this long. */
export const TRIP_LATE_MIN = 120;
export const tripDue = (leaves: Date, now: Date, lead: number | null) =>
  lead !== null && now.getTime() >= leaves.getTime() - lead * 60_000 && now.getTime() < leaves.getTime() + TRIP_LATE_MIN * 60_000;

/** Sent when a trip they were told about is called off or given to somebody else, or leaves at another time. */
const dayIn = (d: Date, lang: TgLang) => shortDay(d, lang === "ml" ? "ml" : "en");
export const tripOffText = (leaves: Date, lang: TgLang = "both") => `❌ ${b(formatTime(leaves))}  ${say(lang)("ഈ യാത്ര നിങ്ങൾ പോകേണ്ടതില്ല.", "You are not going on this trip.")}`;
export const tripMovedText = (was: Date, leaves: Date, lang: TgLang = "both") =>
  `🔁 ${b(`${formatTime(was)} → ${istDateKey(was) === istDateKey(leaves) ? "" : `${dayIn(leaves, lang)} `}${formatTime(leaves)}`)}  ${say(lang)("യാത്രയുടെ സമയം മാറി.", "This trip leaves at another time.")}`;

/** When the last thing on a sheet ends, in minutes since 1970 (0: nothing on it). */
export const sheetEnds = (sections: SheetSection[]) => Math.max(0, ...sections.flatMap((s) => s.items.map((i) => Math.floor(i.end.getTime() / 60_000))));

export interface TripCard {
  id: string;
  executive: string;
  plannedDeparture: Date;
  actualDeparture: Date | null;
  actualArrival: Date | null;
  cancelled: boolean;
  /** The legs this person drives, in order. */
  legs: { start: Date; end: Date; mode: string; from: string; to: string; vehicle: string | null; pickup: string | null }[];
  /** The ends this person may mark (first leg: departed, last leg: arrived). */
  may: Record<TripEnd, boolean>;
}

/** The next thing this person can mark, or null. Somebody else leaving first does not hide "Arrived". */
export function nextMark(t: Pick<TripCard, "actualDeparture" | "actualArrival" | "cancelled" | "may">): TripEnd | null {
  if (t.cancelled || t.actualArrival) return null;
  if (!t.actualDeparture && t.may.departed) return "departed";
  return t.may.arrived ? "arrived" : null;
}

export function tripText(t: TripCard, lang: TgLang = "both"): string {
  const two = say(lang);
  // Another day than the one it was to leave on is said with its date.
  const at = (d: Date) => (istDateKey(d) === istDateKey(t.plannedDeparture) ? formatTime(d) : `${dayIn(d, lang)} ${formatTime(d)}`);
  const lines = [
    ...t.legs.flatMap((l) => [
      `${icon(l.mode)} ${when(l.start, l.end)}  ${line(l.from)} → ${line(l.to)}`,
      ...[line(l.vehicle), l.pickup ? `${two("കയറുന്ന സ്ഥലം", "Pickup")}: ${line(l.pickup)}` : ""].filter(Boolean).map((r) => `   ${r}`),
    ]),
    `👤 ${line(t.executive)}`,
    ...(t.cancelled ? ["", b(`❌ ${two("ഈ യാത്ര റദ്ദാക്കി", "This trip is cancelled")}`)] : []),
    ...(t.actualDeparture ? ["", `✅ ${b(two(`${at(t.actualDeparture)}-ന് പുറപ്പെട്ടു`, `Left at ${at(t.actualDeparture)}`))}`] : []),
    ...(t.actualArrival ? [`🏁 ${b(two(`${at(t.actualArrival)}-ന് എത്തി`, `Arrived at ${at(t.actualArrival)}`))}`] : []),
    ...(t.cancelled || t.actualArrival || !t.legs.some((l) => CAR.includes(l.mode)) ? [] : ["", `<i>${esc(liveHint(lang))}</i>`]),
  ];
  return fitLines(lines, TELEGRAM_MAX, "…");
}

export type TripKeyboard = { inline_keyboard: (InlineButton | { text: string; url: string })[][] };

export function tripKeyboard(t: TripCard, lang: TgLang = "both"): TripKeyboard {
  const two = say(lang);
  const next = nextMark(t);
  const road = t.cancelled || t.actualArrival ? undefined : t.legs.find((l) => CAR.includes(l.mode));
  const rows: TripKeyboard["inline_keyboard"] = [];
  if (next) rows.push([{ text: next === "departed" ? `🚗 ${two("പുറപ്പെട്ടു", "Departed")}` : `🏁 ${two("എത്തി", "Arrived")}`, callback_data: `t:${next === "departed" ? "dep" : "arr"}:${t.id}` }]);
  // Very long places would make a link Telegram refuses, and the message with it.
  const url = road && directionsUrl(road.from, road.to);
  if (url && url.length <= 2000) rows.push([{ text: `🗺 ${two("വഴി", "Directions")}`, url }]);
  return { inline_keyboard: rows };
}

// "Is it over?": asked when a programme is about to end, with buttons.

/** Asked this long before the expected end, so the next trip can be planned in time. */
export const OVER_ASK_BEFORE_MIN = 5;
/** A late worker still asks for this long after the end; by then the PAs have been asked too. */
export const OVER_LATE_MIN = 120;
/** A button is still taken this long after the end. */
export const OVER_TAP_WITHIN_MIN = 12 * 60;

/** Never before it starts, however short it is. */
export const overDue = (p: { start: Date; end: Date }, now: Date) =>
  now >= p.start && now.getTime() >= p.end.getTime() - OVER_ASK_BEFORE_MIN * 60_000 && now.getTime() < p.end.getTime() + OVER_LATE_MIN * 60_000;
export const overOpen = (p: { start: Date; end: Date }, now: Date) => now >= p.start && now.getTime() < p.end.getTime() + OVER_TAP_WITHIN_MIN * 60_000;

/** "Over" comes up where "+15" was: a second tap this soon after an answer is not a new answer. */
export const OVER_AFTER_ANSWER_MS = 60_000;

/**
 * The staff who are with the executive when a programme ends: put on that day and not gone by then,
 * or the driver who brings them there or takes them on. `trips`: that executive's, not cancelled, legs
 * in order. Of trips tied to no programme only the last one to leave before it starts, and the first
 * one after it ends that leaves before the `next` programme, so no other driver learns where they are.
 */
export function staffAtEnd(
  p: { id: string; start: Date; end: Date; next: Date | null },
  people: { driverId: string | null; from: Date | null; until: Date | null }[],
  trips: { fromProgrammeId: string | null; toProgrammeId: string | null; departs: Date; drivers: (string | null)[] }[],
): Set<string> {
  const inOrder = [...trips].sort((a, b) => a.departs.getTime() - b.departs.getTime());
  const before = inOrder.filter((t) => t.departs < p.start).at(-1);
  const after = inOrder.find((t) => t.departs >= p.end && (!p.next || t.departs < p.next));
  const loose = (t: (typeof trips)[number] | undefined) => (t && !t.toProgrammeId && !t.fromProgrammeId ? t.drivers : []);
  const ids = [
    ...people.filter((x) => (!x.from || x.from < p.end) && (!x.until || x.until >= p.end)).map((x) => x.driverId),
    // Car, flight, car: the first driver stays behind, the last one is at the programme.
    ...trips.flatMap((t) => [...(t.toProgrammeId === p.id ? t.drivers.slice(-1) : []), ...(t.fromProgrammeId === p.id ? t.drivers.slice(0, 1) : [])]),
    ...loose(before).slice(-1),
    ...loose(after).slice(0, 1),
  ];
  return new Set(ids.filter((id) => id !== null));
}

export interface OverCard {
  id: string;
  title: string;
  venue: string | null;
  executive: string;
  start: Date;
  /** The expected end: the official one, or later when it runs over. */
  end: Date;
  state: "ask" | "longer" | "over" | Exclude<Off, null>;
}

export function overText(c: OverCard, lang: TgLang = "both"): string {
  const two = say(lang);
  const head = {
    ask: `❓ ${b(two("കഴിഞ്ഞോ?", "Is it over?"))}`,
    longer: `⏱ ${b(two(`${formatTime(c.end)} വരെ നീളും`, `Runs over until ${formatTime(c.end)}`))}`,
    over: `✅ ${b(two("കഴിഞ്ഞു", "Over"))}`,
    ...offWords(two),
  }[c.state];
  return [head, `📍 ${when(c.start, c.end)}  ${line(c.title)}`, ...(c.venue ? [`   ${line(c.venue)}`] : []), `👤 ${line(c.executive)}`].join("\n");
}

/**
 * The running-over buttons carry the end shown, so only the first answer moves it. Once it was made
 * longer only "Over" stays: a quick second tap adds nothing, and the question comes again later.
 */
export function overKeyboard(c: OverCard, lang: TgLang = "both"): InlineKeyboard {
  if (c.state !== "ask" && c.state !== "longer") return { inline_keyboard: [] };
  const over = [programmeButton(`✅ ${say(lang)("കഴിഞ്ഞു", "Over")}`, "done", c.id)];
  return { inline_keyboard: c.state === "longer" ? [over] : [over, [programmeButton("+15 min", "x15", c.id, c.end), programmeButton("+30 min", "x30", c.id, c.end), programmeButton("+45 min", "x45", c.id, c.end)]] };
}

export const overTooSoon = (lang: TgLang) => say(lang)("ഇപ്പോൾ രേഖപ്പെടുത്തിയതേയുള്ളൂ. കഴിഞ്ഞെങ്കിൽ ഒരു മിനിറ്റിനു ശേഷം അമർത്തുക.", "It was just recorded. If it is over, tap again in a minute.");

/** Why a mark was refused (the codes of TripRefusal). */
const t = (ml: string, en: string) => [ml, en] as const;
const TRIP_REFUSED = {
  gone: t("ഈ യാത്ര ഇപ്പോഴില്ല.", "This trip no longer exists."),
  "not-yours": t("ഇത് നിങ്ങൾ ഓടിക്കുന്ന യാത്രയല്ല.", "You can mark only your own trips."),
  cancelled: t("ഈ യാത്ര റദ്ദാക്കി.", "This trip is cancelled."),
  early: t("ഇപ്പോൾ രേഖപ്പെടുത്താൻ സമയമായിട്ടില്ല.", "It is too early to mark this trip."),
  "not-left": t("ആദ്യം പുറപ്പെട്ടത് രേഖപ്പെടുത്തണം.", "The departure must be recorded first."),
  order: t("പുറപ്പെട്ട ഉടനെ എത്തിയതായി രേഖപ്പെടുത്താനാവില്ല.", "The arrival must be after the departure."),
  busy: t("ഒരേ സമയം മറ്റൊരാൾ മാറ്റി. വീണ്ടും അമർത്തുക.", "Someone changed it at the same moment. Tap again."),
} as const;
export type TripRefusalCode = keyof typeof TRIP_REFUSED;
export const tripRefused = (code: TripRefusalCode, lang: TgLang) => say(lang)(...TRIP_REFUSED[code]);
