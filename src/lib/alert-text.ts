// The words and buttons of one alert for one person (REBUILD.md 7, DECISIONS.md 11). Pure.
// Everything people typed is escaped (tg-html.ts). A button carries only a short id: 64 bytes at most.
import { alertWords, type AlertWords } from "@/i18n/alert-messages";
import { clockWords, dmy, fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { QUICK, type AlertAnswer, type SentKind } from "./alerts";
import type { Facts } from "./alert-due";
import { sheetLines, dayTitle, unpackRows } from "./day-sheet";
import { readWayFacts } from "./on-the-way";
import { rupees } from "./fund-sums";
import type { Honorific } from "./term";
import { b, esc } from "./tg-html";
import { istDateKey, toInputDateTime } from "./time";

export interface Reader {
  /** "sir" / "madam" for the member, else null and the name is used. */
  honorific: Honorific | null;
  name: string;
  locale: Locale;
  /** Somebody without a login: no links into the app, and nothing about a private programme. */
  outside: boolean;
}

const HONOR: Record<Locale, Record<Honorific, string>> = { en: { sir: "Sir", madam: "Madam" }, ml: { sir: "സാർ", madam: "മാഡം" } };

/** One line of what somebody typed: no line breaks, not endless. */
const line = (v: unknown, max = 160) => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
/** Fills a sentence; every value is escaped. */
const say = (text: string, v: Record<string, unknown>) => fmt(text, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, esc(line(x))])));

export const calledAs = (r: Reader) => (r.honorific ? HONOR[r.locale][r.honorific] : line(r.name, 60));
export const minutesWords = (n: number, w: AlertWords) => {
  const h = Math.floor(n / 60);
  const m = n % 60;
  return !h ? fmt(w.units.min, { n: m }) : m ? fmt(w.units.hrMin, { h, m }) : fmt(w.units.hr, { h });
};
export const daysWords = (n: number, w: AlertWords) => (n === 1 ? w.units.day : fmt(w.units.days, { n }));
export const timeWords = (d: Date) => clockWords(toInputDateTime(d).slice(11, 16));

const date = (v: unknown) => new Date(String(v));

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
      return plain(w.taskDone.title, { text: f.text });
    case "daySheet":
      return plain(w.sheet.title, { day: dayTitle(String(f.day), r.locale) });
    case "leftYet":
      return plain(w.leftYet.title, { time: timeWords(date(f.startsAt)), what: f.private ? w.leftYet.private : f.title });
    case "onTheWay": {
      const works = readWayFacts(f);
      const n = works.length + Number(f.more ?? 0);
      return n === 1 ? plain(w.onTheWay.one, { work: works[0].name }) : plain(w.onTheWay.title, { n });
    }
  }
}

/** What follows the title, addressed to the person (HTML, escaped). */
function alertBody(kind: SentKind, f: Facts, r: Reader, today: string): string {
  const w = alertWords(r.locale);
  const to = calledAs(r);
  const where = f.officer ? fmt(w.withOfficer, { officer: line(f.officer), stage: line(f.stage) }) : fmt(w.atStage, { stage: line(f.stage) });
  // The programme a promise was made at, when it has a name that may be told.
  const promisedAt = f.at ? [say(w.promise.at, { at: f.at, date: dmy(String(f.on)) })] : [];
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
    case "promise":
      return [say(w.promise.body, { to, text: f.text }), ...promisedAt].join("\n");
    case "taskDone":
      return [say(w.taskDone.body, { to }), ...promisedAt, say(w.taskDone.by, { by: f.by ?? w.theOffice })].join("\n");
    case "weekly":
      return [
        say(w.weekly.body, { to }),
        say(w.weekly.programmes, { n: f.programmes }),
        say(w.weekly.waiting, { n: f.waiting }),
        say(w.weekly.moving, { n: f.moving }),
        // Up to three funds: "fund0" its name, "left0" what is left.
        ...[0, 1, 2].filter((i) => f[`fund${i}`]).map((i) => (Number(f[`left${i}`]) < 0 ? say(w.weekly.over, { fund: f[`fund${i}`], over: rupees(Number(f[`left${i}`])) }) : say(w.weekly.fund, { fund: f[`fund${i}`], left: rupees(Number(f[`left${i}`])) }))),
      ].join("\n");
    case "daySheet":
      return [say(w.sheet.body, { to }), "", ...sheetLines(unpackRows(f.rows), r.locale, r.outside)].join("\n");
    case "leftYet": {
      const time = timeWords(date(f.startsAt));
      const place = f.place && !(f.private && r.outside) ? f.place : null;
      const lines = [say(w.leftYet.body, { to }), place ? say(w.leftYet.due, { place, time }) : say(w.leftYet.dueNoPlace, { time })];
      if (f.leg) lines.push(say(w.leftYet.legs[f.leg as "flight"], { time: timeWords(date(f.legAt)) }));
      // Only while it is still true: after that time nobody can arrive on time by leaving "by" it.
      else if (f.leaveBy && !f.late) lines.push(say(w.leftYet.leave, { time: timeWords(date(f.leaveBy)) }));
      return lines.join("\n");
    }
    case "onTheWay": {
      const works = readWayFacts(f);
      const o = w.onTheWay;
      return [
        say(works.length === 1 ? o.askOne : o.body, { to }),
        ...works.flatMap((x, i) => {
          const at = [x.name, x.place && x.place !== x.name ? x.place : null].filter(Boolean).join(", ");
          const about = [rupees(x.amount), x.stage, x.officer, x.spent > 0 ? fmt(o.spent, { spent: rupees(x.spent) }) : null].filter(Boolean).map((v) => line(v, 80)).join(" · ");
          return ["", `${works.length > 1 ? `${i + 1}. ` : ""}${esc(line(at))} · ${esc(fmt(x.approx ? o.about : o.km, { n: Math.round(x.km) }))}`, esc(about)];
        }),
        ...(Number(f.more) > 0 ? ["", say(o.more, { n: f.more })] : []),
      ].join("\n");
    }
  }
}

export type Button = { text: string; callback_data: string } | { text: string; url: string };

/** "a:<delivery id without dashes>:<code>"; 36 bytes and the code. */
export const buttonData = (deliveryId: string, code: string) => `a:${deliveryId.replaceAll("-", "")}:${code}`;

export type Pressed = { type: "answer"; answer: AlertAnswer } | { type: "other" } | { type: "stages" } | { type: "stage"; id8: string } | { type: "visit"; id8: string; at: string | null } | { type: "back" } | { type: "view" };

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
  if (code === "Y" && value && /^[0-9a-f]{8}([01]\d|2[0-3])[0-5]\d$/.test(value)) return { deliveryId, pressed: { type: "visit", id8: value.slice(0, 8), at: `${value.slice(8, 10)}:${value.slice(10)}` } };
  if (value) return null;
  if (code === "L") return answer({ type: "left" });
  if (code === "C") return answer({ type: "call" });
  if (code === "P") return answer({ type: "pa" });
  if (code === "N") return answer({ type: "no" });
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

/** Telegram takes https addresses only; without one there is no such button. */
const link = (text: string, app: string, path: string): Button[] => (app.startsWith("https://") ? [{ text, url: `${app}${path}` }] : []);

/** The main answer first, quick times three in a row, "another time" last. */
export function alertButtons(kind: SentKind, deliveryId: string, s: Subject, r: Reader, app: string): Button[][] {
  const w = alertWords(r.locale);
  const btn = (text: string, code: string): Button => ({ text, callback_data: buttonData(deliveryId, code) });
  const go = (text: string, path: string) => (r.outside ? [] : link(text, app, path));
  const rows: Button[][] = [];
  if (kind === "leftYet") rows.push([btn(w.buttons.left, "L")]);
  if (kind === "fileStuck") rows.push([btn(w.buttons.moved, "F")]);
  if (kind === "fileStill") rows.push([btn(w.buttons.call, "C"), btn(w.buttons.pa, "P")], [btn(w.buttons.moved, "F")]);
  if (kind === "lastDate" || kind === "followUp") rows.push(go(w.buttons.work, `/fund/work/${s.workId}`));
  if (kind === "fundUsed") rows.push(go(w.buttons.fund, `/fund?fund=${s.fundId}`));
  if (kind === "yearEnd") rows.push(go(w.buttons.addWork, `/fund/work/new?fund=${s.fundId}`));
  if (kind === "workDone") rows.push([...go(w.buttons.addProgramme, `/programmes/new?work=${s.workId}`), btn(w.buttons.no, "N")]);
  if (kind === "weekly") rows.push(go(w.buttons.all, "/fund"));
  if (kind === "onTheWay") {
    const works = readWayFacts((s.facts ?? {}) as Facts);
    // Adding a programme needs a login.
    if (!r.outside) rows.push(...works.map((x, i): Button[] => [btn(works.length === 1 ? w.buttons.visit : line(fmt(w.buttons.visitOf, { n: i + 1, work: x.name }), 60), `A${x.id.replaceAll("-", "").slice(-8)}`)]), [btn(w.buttons.noVisit, "N")]);
    rows.push(works.length === 1 ? go(w.buttons.work, `/fund/work/${works[0].id}`) : go(w.buttons.works, `/calendar/${String((s.facts as Facts | undefined)?.day ?? "")}`));
  }
  if (kind === "promise" || kind === "taskDone") {
    const at = (s.facts as Facts | undefined)?.programmeId;
    rows.push([...(at ? go(w.buttons.programme, `/programmes/${String(at)}`) : []), ...go(w.buttons.todo, "/todo")]);
  }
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
    text: [b(line(work.name)), say(slots.length ? w.visit.ask : w.visit.noRoom, { to: calledAs(r) }), ...(slots.length ? ["", ...slots.map((s) => `${b(clockWords(s.at))}  ${where(s)}`)] : [])].join("\n"),
    buttons: [...slots.map((s): Button[] => [{ text: clockWords(s.at), callback_data: buttonData(deliveryId, `Y${id8}${s.at.replace(":", "")}`) }]), link(w.visit.other, app, `/programmes/new?visit=${work.id}&date=${day}`)].filter((x) => x.length > 0),
  };
}

export function alertText(kind: SentKind, f: Facts, r: Reader, today: string): string {
  return kind === "weekly" ? alertBody(kind, f, r, today) : `${b(alertTitle(kind, f, r))}\n${alertBody(kind, f, r, today)}`;
}

/** The one morning message for several alerts: the week first, then a numbered line and button each. */
export function morningMessage(items: { deliveryId: string; kind: SentKind; facts: Facts }[], r: Reader, today: string): { text: string; buttons: Button[][] } {
  const w = alertWords(r.locale);
  const week = items.find((x) => x.kind === "weekly");
  const rest = items.filter((x) => x !== week);
  const head = week ? alertBody("weekly", week.facts, r, today) : say(w.morning.body, { to: calledAs(r) });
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
    time: timeWords(a.answer === "left" ? (a.at ?? new Date()) : againAt(a)),
    date: dmy(String(a.facts.until ?? istDateKey(a.at ?? new Date()))),
  };
}

const keyOf = (a: Answered) => (a.answer === "later" ? a.unit : a.answer) as "left" | "minutes" | "days" | "moved" | "call" | "pa" | "no";

/** Under the message once somebody answered: who, and what. */
export function answeredLine(a: Answered, locale: Locale): string {
  const w = alertWords(locale);
  return a.state === "answered" && a.answer ? say(w.answered[keyOf(a)], answerValues(a, locale)) : w.answered.closed;
}

/** What the person who answered reads. */
export const thanksLine = (a: Answered, locale: Locale): string => say(alertWords(locale).thanks[keyOf(a)], answerValues(a, locale));

/** "Late by 15 minutes" told to the others as a message of its own. */
export const lateLine = (a: Answered, r: Reader): string => say(alertWords(r.locale).late, { to: calledAs(r), ...answerValues(a, r.locale) });
