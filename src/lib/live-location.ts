// Live location that somebody shares with the bot on Telegram (pure). Who may be shown on which
// executive's day, until when, and what the office reads. Only the last position is ever kept.
import { istDateKey } from "./time";
import { esc } from "./tg-html";
import { say, sayLong, type TgLang } from "./tg-lang";
import { minutesForKm, roadKmBetween, type Point } from "./travel-estimate";

/** A position is written at most this often for one person. */
export const LIVE_EVERY_MS = 20_000;
/** No new position for this long: said as "last seen" (the phone has no signal, or stands still). */
export const LIVE_QUIET_MIN = 5;
/** … and after this long it is gone. */
export const LIVE_GONE_MS = 30 * 60_000;
/** Shared "until I turn it off": the app still lets go of it after this long. */
export const LIVE_MAX_MS = 12 * 3600_000;
/** A person of the day who joins at 14:00 may start to share a little before. */
const JOIN_EARLY_MS = 60 * 60_000;

/** "self" the executive, "with" somebody who goes along, "driver" of a trip. */
export type LiveRole = "self" | "with" | "driver";

/** Until when this sharing counts, or null when it is over. `period`: seconds, from Telegram; absent once it was stopped. */
export function liveUntil(sentAt: Date, period: number | undefined, now: Date): Date | null {
  if (!period || period <= 0) return null;
  const until = new Date(sentAt.getTime() + Math.min(period * 1000, LIVE_MAX_MS));
  return until > now ? until : null;
}

export interface LiveTrip {
  executiveId: string;
  departs: Date;
  left: Date | null;
  arrived: Date | null;
  /** This person drives it. */
  mine: boolean;
}

export interface LiveDay {
  trips: LiveTrip[];
  /** Executives whose day they were put on, with their times. */
  people: { executiveId: string; from: Date | null; until: Date | null }[];
  /** Their own profile, for an executive. */
  self: string[];
}

export type LiveFor = { executiveId: string; role: LiveRole } | { none: "not-today" | "over" };

/**
 * Whose day a person's position belongs to now. A trip they are driving comes first, then the day
 * they were put on, then the next trip they drive today. When all the trips are over, so is this.
 * `began`: when they started to share. On the next day it counts only while a trip is under way:
 * somebody who left it on in the evening is not seen at home.
 */
export function liveFor(all: LiveDay, now: Date, began: Date = now): LiveFor {
  const moving = (t: LiveTrip) => t.left !== null && t.arrived === null;
  let day = all;
  if (istDateKey(began) !== istDateKey(now)) {
    const trips = all.trips.filter(moving);
    const going = (id: string) => trips.some((t) => t.executiveId === id);
    if (trips.length === 0) return { none: "over" };
    day = { trips, self: all.self.filter(going), people: all.people.filter((p) => going(p.executiveId)) };
  }
  const over = (trips: LiveTrip[]) => trips.length > 0 && trips.every((t) => t.arrived !== null);
  const near = (a: LiveTrip, b: LiveTrip) => Math.abs(a.departs.getTime() - now.getTime()) - Math.abs(b.departs.getTime() - now.getTime());
  for (const executiveId of day.self) {
    if (!over(day.trips.filter((t) => t.executiveId === executiveId))) return { executiveId, role: "self" };
  }
  const mine = day.trips.filter((t) => t.mine);
  const driving = mine.filter(moving).sort(near)[0];
  if (driving) return { executiveId: driving.executiveId, role: "driver" };
  const on = day.people.filter((p) => (!p.from || now.getTime() >= p.from.getTime() - JOIN_EARLY_MS) && (!p.until || now < p.until));
  const along = on.find((p) => !over(day.trips.filter((t) => t.executiveId === p.executiveId)));
  // Somebody who drives for the executive they go along with is called the driver.
  if (along) return { executiveId: along.executiveId, role: mine.some((t) => t.executiveId === along.executiveId) ? "driver" : "with" };
  const next = mine.filter((t) => t.arrived === null).sort(near)[0];
  if (next) return { executiveId: next.executiveId, role: "driver" };
  return { none: day !== all || day.self.length + on.length + mine.length > 0 ? "over" : "not-today" };
}

/** "12.34567,76.54321" ⇄ a point; anything else is null. Five decimals are about a metre. */
export const pointText = (p: Point) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`;
export function readPoint(text: string | null): Point | null {
  const m = /^(-?\d{1,2}\.\d{5}),(-?\d{1,3}\.\d{5})$/.exec(text ?? "");
  return m ? { latitude: Number(m[1]), longitude: Number(m[2]) } : null;
}

/** How far from the next place, as a rough road distance and time; null when they are there (about 300 m). */
export function away(here: Point, to: Point): { km: number; minutes: number } | null {
  const km = roadKmBetween(here, to);
  return km < 0.45 ? null : { km: km < 10 ? Math.round(km * 10) / 10 : Math.round(km), minutes: minutesForKm(km) };
}

/** What the bot answers, in the person's language (HTML: the name is escaped). */
export const liveWords = (lang: TgLang) => {
  const two = sayLong(lang);
  return {
    started: (name: string, executive = esc(name)) =>
      `📍 <b>${say(lang)("ലൈവ് ലൊക്കേഷൻ കിട്ടുന്നുണ്ട്", "Live location is on")}</b>\n\n${two(
        `${executive}-ന്റെ ഓഫീസിനു മാത്രം കാണാം; അവസാന സ്ഥാനം മാത്രം സൂക്ഷിക്കും, യാത്ര കഴിയുമ്പോൾ മായും.`,
        `Only the office of ${executive} sees it. Only the last position is kept, and it goes when the trip is over.`,
      )}`,
    notLive: `📍 ${two("ഇത് ഒരു സ്ഥാനം മാത്രമാണ്. യാത്രയിൽ കാണാൻ: 📎 → Location → “Share My Live Location” → സമയം തിരഞ്ഞെടുക്കുക.", "That is one position only. To be seen on the way: 📎 → Location → “Share My Live Location”, and choose how long.")}`,
    "not-today": two(
      "ഇന്നത്തെ ദിവസത്തിൽ നിങ്ങളെ ചേർത്തിട്ടില്ല; അതുകൊണ്ട് ഈ ലൊക്കേഷൻ ആരും കാണില്ല. ഓഫീസിനോട് “കൂടെ ആരൊക്കെ”-യിൽ ചേർക്കാൻ പറയുക.",
      "You are not on anybody's day now, so nobody sees this location. Ask the office to add you.",
    ),
    over: two("ഇന്നത്തെ യാത്രകൾ കഴിഞ്ഞു; ലൊക്കേഷൻ സൂക്ഷിച്ചില്ല. പങ്കിടൽ നിർത്താം.", "Today's trips are over: the location was not kept. You can stop sharing."),
  };
};

/** In the driver's trip message: a bot cannot ask for a live location with a button. */
export const liveHint = (lang: TgLang) => `📍 ${say(lang)("ലൈവ് ലൊക്കേഷൻ നൽകാൻ", "To share your live location")}: 📎 → Location → Share My Live Location`;
