// The words and buttons of one alert for one person (REBUILD.md 7, DECISIONS.md 11). Pure.
// Everything people typed is escaped (tg-html.ts). A button carries only a short id: 64 bytes at most.
import { alertWords, type AlertWords } from "@/i18n/alert-messages";
import { clockWords, dmy, fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { QUICK, type AlertAnswer, type SentKind } from "./alerts";
import type { Facts } from "./alert-due";
import { asksDone } from "./alerts";
import { asksOffice } from "./journey-due";
import { sheetLines, dayTitle, unpackRows } from "./day-sheet";
import { dayPart } from "./home-view";
import { maskPhones } from "./mask-phones";
import { readWayFacts } from "./on-the-way";
import { rupees } from "./fund-sums";
import { GREET_CASES, isLateCase, type GreetCase } from "./greeting";
import { honorWord, isHonorific, mlCase, type Honorific } from "./honorific";
import { b, esc } from "./tg-html";
import { BREAK_LENGTHS, BREAK_NOW, type BreakNow } from "./trip-break";
import { istDateKey, istHour, toInputDateTime } from "./time";
import { timeOn } from "./when-words";

export interface Reader {
  /** Sir, Madam or the office's own word for the member, else null and the name is used. */
  honorific: Honorific | null;
  name: string;
  locale: Locale;
  /** Somebody without a login: no links into the app, and nothing about a private programme. */
  outside: boolean;
  /** The login's id, else the person's. */
  id?: string;
  /** The office leader: spoken to by name. */
  leader?: boolean;
}

/** One line of what somebody typed: no line breaks, not endless, and never a phone number. */
const line = (v: unknown, max = 160) => {
  const s = maskPhones(String(v ?? "").replace(/\s+/g, " ").trim());
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
/** Fills a sentence; every value is escaped. */
const say = (text: string, v: Record<string, unknown>) => fmt(text, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, esc(line(x))])));

export const calledAs = (r: Reader) => (r.honorific ? honorWord(r.honorific, r.locale) : line(r.name, 60));
export const minutesWords = (n: number, w: AlertWords) => {
  const h = Math.floor(n / 60);
  const m = n % 60;
  return !h ? fmt(w.units.min, { n: m }) : m ? fmt(w.units.hrMin, { h, m }) : fmt(w.units.hr, { h });
};
export const daysWords = (n: number, w: AlertWords) => (n === 1 ? w.units.day : fmt(w.units.days, { n }));
export const timeWords = (d: Date) => clockWords(toInputDateTime(d).slice(11, 16));

const date = (v: unknown) => new Date(String(v));

/** Of a private programme, and not shown to be for this reader (`factsFor` in server/private.ts): no place and no way to it. */
const covered = (f: Facts) => !!f.private && f.seen !== true;

/** One emoji with a meaning at the head of a line, never more. */
const mark = (emoji: string, text: string) => `${emoji} ${text}`;
const way = (mode: unknown) => (mode === "train" ? "🚆" : "✈️");

const TITLE_MARKS: Record<SentKind, string> = { fileStuck: "📁", fileStill: "📁", lastDate: "📅", fundUsed: "💰", yearEnd: "💰", workDone: "✅", weekly: "🗓", onTheWay: "🛣", leftYet: "🚗", arrivedYet: "📍", overYet: "📍", taskDone: "✅", daySheet: "🗓", paperEnds: "📄", runningLate: "⏰", journey: "✈️", journeyNow: "✈️", landedYet: "🛬", followUp: "📁", promise: "📌", greeting: "📍" };
const titleMark = (kind: SentKind, f: Facts) => (kind === "taskDone" && f.how === "cannot" ? "⚠️" : (kind === "journey" || kind === "journeyNow" || kind === "landedYet") && f.mode === "train" ? "🚆" : TITLE_MARKS[kind]);

const GREET_MARK: Record<GreetCase, string> = { early: "🌟", leftOk: "👍", late: "⏰", lateTime: "⏰", lateLeave: "⏰", lateHurry: "⏰", leftLate: "⏰" };

/**
 * The word after "arrived" or "left" as this person reads it (lines, escaped): the member as sir or madam,
 * the office leader and the people along by their own name. Null: they read the usual message.
 */
export function greetText(f: Facts, r: Reader): string[] | null {
  const c = GREET_CASES.find((x) => x === f.gc);
  if (!c) return null;
  const w = alertWords(r.locale);
  const g = w.greet;
  const late = isLateCase(c);
  const honor: Honorific = isHonorific(f.gh) ? f.gh : "sir";
  const word = honorWord(honor, r.locale);
  const plain = honor === "sir" || honor === "madam" ? honor : null;
  const pick = (list: readonly string[]) => list[Number(f.gv ?? 0) % list.length];
  const words = { to: calledAs(r), sir: r.locale === "en" ? (plain ?? word) : word, what: f.gw, n: minutesWords(Number(f.gn ?? 0), w), time: f.gat ? timeWords(date(f.gat)) : "" };
  if (r.honorific) return [mark(GREET_MARK[c], say(pick(g.member[c]), words))];
  const along = String(f.gwith ?? "").split(",").includes(r.id ?? "-");
  if (!r.leader && !(late && along)) return null;
  const ask = r.leader ? g.askLeader : g.askAlong;
  return [mark(GREET_MARK[c], say(pick(g.office[c]), words)), ...(late ? [mark(r.leader ? "📞" : "🙏", plain ? esc(ask[plain]) : say(ask.own, { who: r.locale === "ml" ? mlCase(word, "to") : word }))] : [])];
}

/** "Kerala car: Insurance", or "Raju: Driving licence". */
function paperWords(f: Facts, w: AlertWords): string {
  const paper = f.paper === "other" && f.label ? line(f.label, 40) : w.paperEnds.papers[(f.paper ?? "other") as keyof AlertWords["paperEnds"]["papers"]];
  return f.vehicle || f.person ? `${line(f.vehicle ?? f.person, 60)}: ${paper}` : paper;
}

/** What a message about one flight or train is filled with. */
function legWords(f: Facts, w: AlertWords) {
  const mode = f.mode === "train" ? "train" : "flight";
  const day = (v: unknown) => dmy(istDateKey(date(v)));
  return {
    mode,
    from: f.from,
    end: f.to,
    date: day(f.arrives),
    leaves: f.departs ? `${day(f.departs)}, ${timeWords(date(f.departs))}` : "",
    arrives: f.arrives ? `${istDateKey(date(f.arrives)) === istDateKey(date(f.departs)) ? "" : `${day(f.arrives)}, `}${timeWords(date(f.arrives))}` : "",
    way: `${w.sheet.legs[mode]}${f.carrier ? ` ${line(f.carrier, 60)}` : ""}`,
  } as const;
}
type JourneyWhat = keyof AlertWords["journey"]["titles"];

/** The title: also the line in the morning message and on ഇന്ന് (plain text, not escaped). */
export function alertTitle(kind: SentKind, f: Facts, r: Pick<Reader, "locale" | "outside">): string {
  const w = alertWords(r.locale);
  const plain = (text: string, v: Record<string, unknown>) => fmt(text, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, line(x)])));
  switch (kind) {
    case "fileStuck":
    case "fileStill":
    case "lastDate":
    case "workDone":
    case "followUp":
      return plain(w[kind].title, { work: f.work });
    case "fundUsed":
      return f.level === "over" ? plain(w.fundOver.title, { fund: f.fund }) : plain(w.fundUsed.title, { fund: f.fund, percent: f.percent });
    case "yearEnd":
      return plain(w.yearEnd.title, { fund: f.fund, left: rupees(Number(f.left)) });
    case "weekly":
      return w.weekly.title;
    case "promise":
      return plain(w.promise.title, { text: f.text });
    case "taskDone":
      return plain(f.how === "cannot" ? w.taskDone.cannotTitle : w.taskDone.title, { text: f.text });
    case "daySheet":
      return plain(w.sheet.title, { day: dayTitle(String(f.day), r.locale) });
    case "paperEnds":
      return plain(w.paperEnds.title, { what: paperWords(f, w), date: dmy(String(f.date)) });
    case "leftYet":
    case "arrivedYet":
    case "overYet":
      return plain(w.leftYet.title, { time: timeWords(date(f.startsAt)), what: f.private ? w.leftYet.private : f.title });
    case "runningLate":
      return plain(w.runningLate.title, { n: minutesWords(Number(f.late), w), what: f.private ? w.leftYet.private : f.title });
    case "journey":
    case "journeyNow": {
      if (f.day) return plain(w.journey.titles[f.what as JourneyWhat], { date: dmy(String(f.day)) });
      return plain(w.journey.titles[f.what as JourneyWhat], legWords(f, w));
    }
    case "landedYet": {
      const x = legWords(f, w);
      return plain(w.landedYet.title, { ...x, time: timeWords(date(f.arrives)) });
    }
    case "greeting":
      return plain(f.gc === "leftOk" || f.gc === "leftLate" ? w.greet.title.left : w.greet.title.arrived, { what: f.gw });
    case "onTheWay": {
      const works = readWayFacts(f);
      const n = works.length + Number(f.more ?? 0);
      return n === 1 ? plain(w.onTheWay.one, { work: works[0].name, date: dmy(String(f.day)).slice(0, 5) }) : plain(w.onTheWay.title, { n, date: dmy(String(f.day)).slice(0, 5) });
    }
  }
}

/** What follows the title, addressed to the person (HTML, escaped). */
function alertBody(kind: SentKind, f: Facts, r: Reader, today: string, now: Date): string {
  const w = alertWords(r.locale);
  const to = calledAs(r);
  const hello = w.hello[dayPart(istHour(now))];
  const where = f.officer ? fmt(w.withOfficer, { officer: line(f.officer), stage: line(f.stage) }) : fmt(w.atStage, { stage: line(f.stage) });
  // The programme a promise was made at, when it has a name that may be told.
  const promisedAt = f.at ? [mark("📍", say(w.promise.at, { at: f.at, date: dmy(String(f.on)) }))] : [];
  switch (kind) {
    case "fileStuck":
    case "fileStill":
      return say(w[kind].body, { to, work: f.work, where, days: daysWords(Number(f.days), w) });
    case "lastDate": {
      const what = f.what as "stage" | "decision" | "completion" | "payment";
      const left = Math.round((Date.parse(String(f.date)) - Date.parse(today)) / 86_400_000);
      const when = left < 0 ? w.lastDate.past : left === 0 ? w.lastDate.today : fmt(w.lastDate.left, { n: daysWords(left, w) });
      return say(w.lastDate[what], { to, work: f.work, stage: f.stage, date: dmy(String(f.date)), when, days: daysWords(Number(f.days ?? 0), w) });
    }
    case "fundUsed":
      return f.level === "over" ? say(w.fundOver.body, { to, fund: f.fund, over: rupees(Number(f.over)) }) : say(w.fundUsed.body, { to, fund: f.fund, percent: f.percent, left: rupees(Number(f.left)) });
    case "yearEnd":
      return say(w.yearEnd.body, { to, fund: f.fund, left: rupees(Number(f.left)), days: daysWords(Number(f.days), w) });
    case "workDone":
    case "followUp":
      return say(w[kind].body, { to, work: f.work });
    case "greeting":
      return "";
    case "promise":
      return [say(w.promise.body, { to, text: f.text }), ...promisedAt].join("\n");
    case "taskDone":
      return [say(f.how === "cannot" ? w.taskDone.cannot : f.how === "work" ? w.taskDone.work : w.taskDone.body, { to }), ...(f.note ? [mark("📝", say(f.how === "cannot" ? w.taskDone.reason : w.taskDone.did, { note: f.note }))] : []), ...promisedAt, mark("👤", say(w.taskDone.by, { by: f.by ?? w.theOffice }))].join("\n");
    case "weekly":
      return [
        say(w.weekly.body, { to, hello }),
        mark("🗓", say(w.weekly.programmes, { n: f.programmes })),
        mark("📁", say(w.weekly.waiting, { n: f.waiting })),
        mark("🔨", say(w.weekly.moving, { n: f.moving })),
        // Up to three funds: "fund0" its name, "left0" what is left.
        ...[0, 1, 2].filter((i) => f[`fund${i}`]).map((i) => mark("💰", Number(f[`left${i}`]) < 0 ? say(w.weekly.over, { fund: f[`fund${i}`], over: rupees(Number(f[`left${i}`])) }) : say(w.weekly.fund, { fund: f[`fund${i}`], left: rupees(Number(f[`left${i}`])) }))),
      ].join("\n");
    case "daySheet":
      return [say(w.sheet.body, { to, hello }), "", ...sheetLines(unpackRows(f.rows), r.locale, r.outside)].join("\n");
    case "paperEnds": {
      const left = Math.round((Date.parse(String(f.date)) - Date.parse(today)) / 86_400_000);
      const when = left < 0 ? w.lastDate.past : left === 0 ? w.lastDate.today : fmt(w.lastDate.left, { n: daysWords(left, w) });
      return say(w.paperEnds.body, { to, what: paperWords(f, w), date: dmy(String(f.date)), when });
    }
    case "arrivedYet": {
      const time = timeWords(date(f.startsAt));
      return [say(w.arrivedYet.body, { to }), mark("📍", f.place && !covered(f) ? say(w.leftYet.due, { place: f.place, time }) : say(w.leftYet.dueNoPlace, { time }))].join("\n");
    }
    case "runningLate": {
      const l = w.runningLate;
      const time = (v: unknown) => timeWords(date(v));
      const place = f.place && !covered(f) ? f.place : null;
      const words = { to, at: time(f.markAt), place, time: time(f.expected), due: time(f.startsAt) };
      // Somebody without a login is told about their own programme only: not when a private one before
      // it was left, nor what comes after (DECISIONS 60).
      return [
        r.outside && f.causePrivate ? say("{to},", { to }) : say(l[f.mark as "left" | "arrived" | "over"], words),
        mark("📍", say(place ? l.there : l.thereNoPlace, words)),
        ...[0, 1].filter((i) => !r.outside && f[`then${i}`]).map((i) => mark("➡️", say(l.then, { what: f[`thenPrivate${i}`] ? w.leftYet.private : f[`then${i}`], n: minutesWords(Number(f[`thenLate${i}`]), w) }))),
      ].join("\n");
    }
    case "journey":
    case "journeyNow": {
      const j = w.journey;
      if (f.day) return say(j.body[f.what as JourneyWhat], { to, date: dmy(String(f.day)) });
      const x = legWords(f, w);
      const what = f.what as JourneyWhat;
      const body = what === "noRide" && f.asked ? j.rideAsked : what === "moved" && f.now ? j.movedDay : what === "miss" ? j.miss[x.mode] : j.body[what];
      const lines = [say(body, { to, ...x, now: f.now ? dmy(String(f.now)) : "" }), "", mark(way(f.mode), say("{way}: {from} → {end}", x)), mark("🕒", say(j.times, x))];
      if (kind === "journeyNow" && f.leaveBy && !f.late) lines.push(mark("⏰", say(w.leftYet.leave, { time: timeOn(date(f.leaveBy), istDateKey(date(f.departs))) })));
      else if (what === "leave" && f.beBy) lines.push(mark("⏰", say(j.beBy, { from: f.from, time: timeWords(date(f.beBy)) })));
      return lines.join("\n");
    }
    case "landedYet": {
      const l = w.landedYet;
      return [say(l[f.mode === "train" ? "train" : "flight"], { to }), ...(f.driver ? [mark("🚗", say(l.driver, { driver: f.driver }))] : []), ...(f.wait ? [mark("🅿️", say(l.wait, { wait: f.wait }))] : [])].join("\n");
    }
    case "overYet":
      return [say(w.overYet.body, { to }), ...(f.place && !covered(f) ? [mark("📍", esc(line(f.place)))] : [])].join("\n");
    case "leftYet": {
      const time = timeWords(date(f.startsAt));
      const place = f.place && !covered(f) ? f.place : null;
      const lines = [say(w.leftYet.body, { to }), mark("📍", place ? say(w.leftYet.due, { place, time }) : say(w.leftYet.dueNoPlace, { time }))];
      if (f.leg) lines.push(mark(way(f.leg), say(w.leftYet.legs[f.leg as "flight"], { time: timeWords(date(f.legAt)) })));
      // Only while it is still true: after that time nobody can arrive on time by leaving "by" it.
      if (f.leaveBy && !f.late) lines.push(mark("⏰", say(w.leftYet.leave, { time: timeOn(date(f.leaveBy), istDateKey(date(f.startsAt))) })));
      return lines.join("\n");
    }
    case "onTheWay": {
      const works = readWayFacts(f);
      const o = w.onTheWay;
      return [
        say(works.length === 1 ? o.askOne : o.body, { to, date: dmy(String(f.day)).slice(0, 5) }),
        ...works.flatMap((x, i) => {
          const at = [x.name, x.place && x.place !== x.name ? x.place : null].filter(Boolean).join(", ");
          const about = [rupees(x.amount), x.stage, x.officer, x.spent > 0 ? fmt(o.spent, { spent: rupees(x.spent) }) : null].filter(Boolean).map((v) => line(v, 80)).join(" · ");
          return ["", mark("📍", `${works.length > 1 ? `${i + 1}. ` : ""}${esc(line(at))} · ${esc(fmt(x.approx ? o.about : o.km, { n: Math.round(x.km) }))}`), ...(x.at && x.until ? [mark("🕒", esc(fmt(o.stop, { from: clockWords(x.at), until: clockWords(x.until) }))), ...(x.after || x.before ? [mark("↔️", say(x.after && x.before ? w.visit.between : x.after ? w.visit.after : w.visit.before, { after: x.after ?? null, before: x.before ?? null }))] : [])] : []), mark("💰", esc(about))];
        }),
        ...(Number(f.more) > 0 ? ["", say(o.more, { n: f.more })] : []),
      ].join("\n");
    }
  }
}

export type Button = { text: string; callback_data: string } | { text: string; url: string };

/** "a:<delivery id without dashes>:<code>"; 36 bytes and the code. */
export const buttonData = (deliveryId: string, code: string) => `a:${deliveryId.replaceAll("-", "")}:${code}`;

export type Pressed = { type: "answer"; answer: AlertAnswer } | { type: "other" } | { type: "clock" } | { type: "stages" } | { type: "stage"; id8: string } | { type: "skipVisit"; id8: string } | { type: "visit"; id8: string; at: string | null } | { type: "back" } | { type: "view" } | { type: "break"; /** null: what for, or for how long? 0: taken back. */ minutes: number | null; kind: BreakNow | null } | { type: "go" } | { type: "onWay" };

/** Reads a button; null for anything that is not one of ours. */
export function readButton(data: unknown): { deliveryId: string; pressed: Pressed } | null {
  const m = typeof data === "string" ? /^a:([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12}):([A-Z])([0-9a-f]{1,12})?$/.exec(data) : null;
  if (!m) return null;
  const deliveryId = m.slice(1, 6).join("-");
  const [code, value] = [m[6], m[7]];
  const answer = (a: AlertAnswer) => ({ deliveryId, pressed: { type: "answer" as const, answer: a } });
  if (code === "T" && value && /^\d{1,3}$/.test(value)) return answer({ type: "later", value: Number(value) });
  if (code === "S" && value?.length === 8) return { deliveryId, pressed: { type: "stage", id8: value } };
  // A visit to a work: which one, and once a time is chosen, that time.
  if (code === "A" && value?.length === 8) return { deliveryId, pressed: { type: "visit", id8: value, at: null } };
  if (code === "I" && value?.length === 8) return { deliveryId, pressed: { type: "skipVisit", id8: value } };
  if (code === "Y" && value && /^[0-9a-f]{8}([01]\d|2[0-3])[0-5]\d$/.test(value)) return { deliveryId, pressed: { type: "visit", id8: value.slice(0, 8), at: `${value.slice(8, 10)}:${value.slice(10)}` } };
  // Tapped late and asked when it was: on time (that time), or now.
  if ((code === "E" || code === "G") && value && /^([01]\d|2[0-3])[0-5]\d$/.test(value)) return answer({ type: code === "E" ? "left" : "arrived", at: { clock: `${value.slice(0, 2)}:${value.slice(2)}` } });
  // A break on the way, on the message that says they have left.
  if (code === "Q" && value === "e") return { deliveryId, pressed: { type: "go" } };
  const q = code === "Q" ? /^([a-d])?(0|\d{2,3})?$/.exec(value ?? "") : null;
  if (q && !(q[1] && q[2] === "0")) return { deliveryId, pressed: { type: "break", minutes: q[2] ? Number(q[2]) : null, kind: q[1] ? BREAK_NOW["abcd".indexOf(q[1])] : null } };
  if (value) return null;
  if (code === "Z") return { deliveryId, pressed: { type: "onWay" } };
  if (code === "W") return answer({ type: "left", at: "now" });
  if (code === "X") return answer({ type: "arrived", at: "now" });
  if (code === "L") return answer({ type: "left" });
  if (code === "R") return answer({ type: "arrived" });
  if (code === "D") return answer({ type: "arrived", at: "due" });
  if (code === "K") return { deliveryId, pressed: { type: "clock" } };
  if (code === "C") return answer({ type: "call" });
  if (code === "P") return answer({ type: "pa" });
  if (code === "N") return answer({ type: "no" });
  if (code === "H") return answer({ type: "landed" });
  if (code === "J") return answer({ type: "did" });
  if (code === "O") return { deliveryId, pressed: { type: "other" } };
  if (code === "F") return { deliveryId, pressed: { type: "stages" } };
  if (code === "B") return { deliveryId, pressed: { type: "back" } };
  if (code === "V") return { deliveryId, pressed: { type: "view" } };
  return null;
}

export interface Subject {
  workId: string | null;
  fundId: string | null;
  facts?: unknown;
}

/** The page of the vehicle or the person whose paper it is. */
export const paperPath = (f: Facts) => (f.vehicleId ? `/settings/people/vehicle/${String(f.vehicleId)}` : f.personId ? `/settings/people/${String(f.personId)}` : "/settings/people");

/** Where the office sees to it: the ticket, or the page of the programme's way where one is added. */
export const journeyPath = (f: Facts) => (f.legId ? `/tickets/${String(f.legId)}` : `/programmes/${String(f.programmeId)}/trip?add=flight`);
export const journeyLink = (f: Facts) => (!f.legId ? "add" : f.what === "noRide" ? "ride" : f.what === "rideSent" ? "look" : "ticket") as "add" | "ride" | "look" | "ticket";
export const noLabel = (f: Facts, w: AlertWords) => (f.what === "weekend" ? w.journey.stay : f.what === "moved" ? w.journey.right : w.journey.notNeeded);

/** After "left": the same message lets them say when they are there, also before the time, and that they stop for a
 * break. `pause`: one was said (its minutes, or 0 for none yet); null where none can be taken. */
export function onWayButtons(deliveryId: string, pause: number | null, locale: Locale): Button[][] {
  const w = alertWords(locale).buttons;
  const n = (v: number) => minutesWords(v, alertWords(locale));
  return [
    [{ text: w.arrived, callback_data: buttonData(deliveryId, "R") }],
    ...(pause === null ? [] : pause ? [[{ text: w.goOn, callback_data: buttonData(deliveryId, "Qe") }], [{ text: fmt(w.pauseBack, { n: n(pause) }), callback_data: buttonData(deliveryId, "Q0") }]] : [[{ text: w.pause, callback_data: buttonData(deliveryId, "Q") }]]),
  ];
}
/** What do they stop for, and then: for how long? */
export function breakButtons(deliveryId: string, kind: BreakNow | null, locale: Locale): Button[][] {
  const w = alertWords(locale);
  const code = (k: BreakNow) => "abcd"[BREAK_NOW.indexOf(k)];
  const b = kind
    ? BREAK_LENGTHS.map((v): Button => ({ text: minutesWords(v, w), callback_data: buttonData(deliveryId, `Q${code(kind)}${v}`) }))
    : BREAK_NOW.map((k): Button => ({ text: w.breakKinds[k], callback_data: buttonData(deliveryId, `Q${code(k)}`) }));
  return [b.slice(0, 2), b.slice(2), [{ text: `← ${w.buttons.back}`, callback_data: buttonData(deliveryId, "Z") }]];
}

/** Tapped late: on time, now, or a time of one's own. `typeAt`: the message whose question about the time may be answered. */
export function whenButtons(deliveryId: string, step: "left" | "arrived", onTime: string | null, typeAt: string | null, locale: Locale): Button[][] {
  const w = alertWords(locale).buttons;
  const left = step === "left";
  return [
    ...(onTime ? [[{ text: fmt(left ? w.leftOnTime : w.arrivedOnTime, { time: clockWords(onTime) }), callback_data: buttonData(deliveryId, `${left ? "E" : "G"}${onTime.replace(":", "")}`) }]] : []),
    [{ text: left ? w.leftNow : w.arrived, callback_data: buttonData(deliveryId, left ? "W" : "X") }],
    ...(typeAt ? [[{ text: w.clock, callback_data: buttonData(typeAt, "K") }]] : []),
    ...(left ? [[{ text: `← ${w.back}`, callback_data: buttonData(deliveryId, "B") }]] : []),
  ];
}

/** Telegram takes https addresses only; without one there is no such button. */
const link = (text: string, app: string, path: string): Button[] => (app.startsWith("https://") ? [{ text, url: `${app}${path}` }] : []);

/** The main answer first, quick times three in a row, "another time" last. */
export function alertButtons(kind: SentKind, deliveryId: string, s: Subject, r: Reader, app: string): Button[][] {
  const w = alertWords(r.locale);
  const btn = (text: string, code: string): Button => ({ text, callback_data: buttonData(deliveryId, code) });
  const go = (text: string, path: string) => (r.outside ? [] : link(text, app, path));
  const rows: Button[][] = [];
  if (kind === "leftYet" || kind === "overYet") rows.push([btn(w.buttons.left, "L"), btn(w.buttons.clock, "K")]);
  if (kind === "arrivedYet") rows.push([...((s.facts as Facts | undefined)?.onTime ? [btn(w.buttons.onTime, "D")] : []), btn(w.buttons.arrived, "R")], [btn(w.buttons.clock, "K")]);
  if (kind === "paperEnds") rows.push(go(w.buttons.papers, paperPath((s.facts ?? {}) as Facts)));
  if (kind === "fileStuck") rows.push([btn(w.buttons.moved, "F")]);
  if (kind === "fileStill") rows.push([btn(w.buttons.call, "C"), btn(w.buttons.pa, "P")], [btn(w.buttons.moved, "F")]);
  if (kind === "lastDate" || kind === "followUp") rows.push([...go(w.buttons.work, `/fund/work/${s.workId}`), ...(kind === "followUp" ? [btn(w.buttons.did, "J")] : [])]);
  if (kind === "fundUsed") rows.push(go(w.buttons.fund, `/fund?fund=${s.fundId}`));
  if (kind === "yearEnd") rows.push(go(w.buttons.addWork, `/fund/work/new?fund=${s.fundId}`));
  if (kind === "workDone") rows.push([...go(w.buttons.addProgramme, `/programmes/new?work=${s.workId}`), btn(w.buttons.no, "N")]);
  if (kind === "weekly") rows.push(go(w.buttons.all, "/fund"));
  if (kind === "onTheWay") {
    const works = readWayFacts((s.facts ?? {}) as Facts);
    // Adding a programme needs a login.
    if (!r.outside)
      for (const [i, x] of works.entries()) {
        const id8 = x.id.replaceAll("-", "").slice(-8);
        const one = works.length === 1;
        // The time that fits best is one tap away; another time or day; or not this one.
        rows.push(
          [x.at ? btn(line(fmt(one ? w.buttons.visitAt : w.buttons.visitOfAt, { n: i + 1, work: x.name, time: clockWords(x.at) }), 60), `Y${id8}${x.at.replace(":", "")}`) : btn(one ? w.buttons.visit : line(fmt(w.buttons.visitOf, { n: i + 1, work: x.name }), 60), `A${id8}`)],
          [...(x.at ? [btn(w.buttons.visitOther, `A${id8}`)] : []), one ? btn(w.buttons.noVisit, "N") : btn(fmt(w.buttons.skipOf, { n: i + 1 }), `I${id8}`)],
        );
      }
    rows.push(works.length === 1 ? go(w.buttons.work, `/fund/work/${works[0].id}`) : go(w.buttons.works, `/calendar/${String((s.facts as Facts | undefined)?.day ?? "")}`));
  }
  if (kind === "promise" || kind === "taskDone") {
    const at = (s.facts as Facts | undefined)?.programmeId;
    rows.push([...(at ? go(w.buttons.programme, `/programmes/${String(at)}`) : []), ...go(w.buttons.todo, "/todo")]);
  }
  // A way to the person there: the programme's page has the Call buttons. Never a number here.
  if (kind === "greeting" && r.leader) rows.push(go(w.buttons.programme, `/programmes/${String((s.facts as Facts | undefined)?.programmeId ?? "")}`));
  if (kind === "runningLate" && !covered((s.facts ?? {}) as Facts)) rows.push(go(w.buttons.programme, `/programmes/${String((s.facts as Facts | undefined)?.programmeId ?? "")}`));
  if (kind === "journey" || kind === "journeyNow") {
    const f = (s.facts ?? {}) as Facts;
    // Only the office decides that nothing is needed.
    rows.push([...go(w.journey.links[journeyLink(f)], journeyPath(f)), ...(kind === "journey" && asksOffice(f) && !r.outside ? [btn(noLabel(f, w), "N")] : []), ...(asksDone(kind, f) && !r.outside ? [btn(w.buttons.did, "J")] : [])]);
  }
  if (kind === "landedYet") rows.push([btn(w.landedYet.button[(s.facts as Facts | undefined)?.mode === "train" ? "train" : "flight"], "H")]);
  if (kind === "daySheet") rows.push(go(w.buttons.day, `/calendar/${String((s.facts as Facts | undefined)?.day ?? "")}`));
  const quick = QUICK[kind];
  if (quick) {
    const words = quick.values.map((n) => btn(quick.unit === "minutes" ? minutesWords(n, w) : daysWords(n, w), `T${n}`));
    for (let i = 0; i < words.length; i += 3) rows.push(words.slice(i, i + 3));
    rows.push([btn(w.buttons.other, "O")]);
  }
  return rows.filter((x) => x.length > 0);
}

/** "Where is the file now?": the stages ahead, one in a row. */
export function stageButtons(deliveryId: string, stages: { id: string; name: string }[], locale: Locale): Button[][] {
  return [...stages.slice(0, 12).map((s): Button[] => [{ text: line(s.name, 60), callback_data: buttonData(deliveryId, `S${s.id.replaceAll("-", "").slice(-8)}`) }]), [{ text: `← ${alertWords(locale).buttons.back}`, callback_data: buttonData(deliveryId, "B") }]];
}

/** "Where does it fit?": the times the app suggests, and the app's form for any other. */
export function visitAsk(deliveryId: string, work: { id: string; name: string }, day: string, slots: { at: string; after: string | null; before: string | null }[], r: Reader, app: string): { text: string; buttons: Button[][] } {
  const w = alertWords(r.locale);
  const id8 = work.id.replaceAll("-", "").slice(-8);
  const where = (s: { after: string | null; before: string | null }) => say(s.after && s.before ? w.visit.between : s.after ? w.visit.after : w.visit.before, { after: s.after, before: s.before });
  return {
    text: [b(line(work.name)), say(slots.length ? w.visit.ask : w.visit.noRoom, { to: calledAs(r) }), ...(slots.length ? ["", ...slots.map((s) => `🕒 ${b(clockWords(s.at))}  ${where(s)}`)] : [])].join("\n"),
    buttons: [...slots.map((s): Button[] => [{ text: clockWords(s.at), callback_data: buttonData(deliveryId, `Y${id8}${s.at.replace(":", "")}`) }]), link(w.visit.other, app, `/programmes/new?visit=${work.id}&date=${day}`)].filter((x) => x.length > 0),
  };
}

/** `now`: the greeting goes by the time of day. */
export function alertText(kind: SentKind, f: Facts, r: Reader, today: string, now = new Date()): string {
  if (kind === "weekly") return alertBody(kind, f, r, today, now);
  // A greeting is said as it is, also where it takes the place of "running late".
  const greet = kind === "runningLate" || kind === "greeting" ? greetText(f, r) : null;
  if (greet) return greet.join("\n");
  return `${titleMark(kind, f)} ${b(alertTitle(kind, f, r))}\n${alertBody(kind, f, r, today, now)}`.trimEnd();
}

/** One message for several alerts (mostly in the morning): the week first, then a numbered line and button each. */
export function morningMessage(items: { deliveryId: string; kind: SentKind; facts: Facts }[], r: Reader, today: string, now = new Date()): { text: string; buttons: Button[][] } {
  const w = alertWords(r.locale);
  const week = items.find((x) => x.kind === "weekly");
  const rest = items.filter((x) => x !== week);
  const head = week ? alertBody("weekly", week.facts, r, today, now) : say(w.morning.body, { to: calledAs(r), hello: w.hello[dayPart(istHour(now))] });
  const lines = rest.map((x, i) => `${i + 1}. ${esc(alertTitle(x.kind, x.facts, r))}`);
  return { text: [head, "", ...lines, ...(rest.length ? ["", w.morning.pick] : [])].join("\n"), buttons: rest.map((x, i) => [{ text: line(`${i + 1}. ${alertTitle(x.kind, x.facts, r)}`, 60), callback_data: buttonData(x.deliveryId, "V") }]) };
}

export interface Answered {
  state: string;
  answer: string | null;
  value: number | null;
  at: Date | null;
  name: string | null;
  facts: Facts;
  unit: "minutes" | "days";
}

/** When the same question comes again. */
export const againAt = (a: Answered) => new Date((a.at ?? new Date()).getTime() + (a.value ?? 0) * 60_000);

function answerValues(a: Answered, locale: Locale) {
  const w = alertWords(locale);
  const n = a.value ?? 0;
  return {
    name: a.name ?? w.theOffice,
    stage: a.facts.movedTo ?? "",
    n: a.unit === "minutes" ? minutesWords(n, w) : daysWords(n, w),
    // The time they gave, else the minute it was tapped.
    time: timeWords(a.answer === "left" || a.answer === "arrived" ? (a.facts.markedAt ? date(a.facts.markedAt) : (a.at ?? new Date())) : againAt(a)),
    date: dmy(String(a.facts.until ?? istDateKey(a.at ?? new Date()))),
  };
}

const keyOf = (a: Answered) =>
  (a.answer === "later" ? a.unit : a.answer === "no" && asksOffice(a.facts) ? (a.facts.what === "weekend" ? "stay" : a.facts.what === "moved" ? "right" : "notNeeded") : a.answer) as keyof AlertWords["thanks"];

/** Under the message once somebody answered: who, and what. */
export function answeredLine(a: Answered, locale: Locale): string {
  const w = alertWords(locale);
  return a.state === "answered" && a.answer ? mark("✅", say(w.answered[keyOf(a)], answerValues(a, locale))) : w.answered.closed;
}

/** What the person who answered reads. */
export const thanksLine = (a: Answered, locale: Locale): string => mark("✅", say(alertWords(locale).thanks[keyOf(a)], answerValues(a, locale)));

/** "Late by 15 minutes" told to the others as a message of its own. */
/** Above a question that comes again; `pa`: to a PA, because nobody on the trip answered. */
export const noAnswerLine = (pa: boolean, locale: Locale) => alertWords(locale)[pa ? "noAnswerPa" : "noAnswer"];
export const lateLine = (kind: SentKind, a: Answered, r: Reader): string => "⏰ " + say(alertWords(r.locale)[kind === "arrivedYet" ? "lateArrive" : kind === "landedYet" ? "lateLand" : kind === "overYet" ? "lateOver" : "late"], { to: calledAs(r), ...answerValues(a, r.locale) });
