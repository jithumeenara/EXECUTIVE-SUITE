import type { Dictionary } from "@/i18n/dictionaries/en";
import { clockWords, fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { clipOf, fullOf, type FullLine } from "@/lib/mascot-voice";
import { addDaysKey, formatTime, istDateKey, istHour, parseISTDateTime } from "@/lib/time";

// The mascot on the dashboard (owner, 30 Dec 2026): what it does and says comes only from what is
// marked and planned: left, a break, late, there, on the flight, the day over. It knows who reads it: the member
// is spoken to; everybody else hears about the member, and what is theirs to do. Pure: nothing is read here.

export const SCENES = ["office", "drive", "late", "conf", "house", "party", "birthday", "calm", "bag", "fly", "train", "tea", "sleep"] as const;
export type Scene = (typeof SCENES)[number];

/** How a line is said: the body, the face and the voice go with it. */
export const ACTS = ["wave", "tell", "ask", "think", "laugh", "eat", "rest", "sad"] as const;
export type Act = (typeof ACTS)[number];

/**
 * What the reader has to do with this trip or flight: the member, who drives it, who goes along, who fetches them at
 * the other end, who works there, the office leader, a driver who does not drive it, and everybody else.
 */
export const ROLES = ["member", "driver", "along", "fetch", "there", "leader", "standby", "office"] as const;
export type MascotRole = (typeof ROLES)[number];
export interface MascotWho {
  /** The language it speaks. */
  locale: Locale;
  /** For the next programme, and for the flight or train: two different trips. */
  trip: MascotRole;
  leg: MascotRole;
  /** The reader as they are called: "Sir" for the member, else their name. */
  to: string;
  /** The member with the name: "Manoj Sir". */
  sir: string;
  /** Without it: "Sir"; to call them ("സാറിനെ"); for them ("സാറിന്"). */
  one: string;
  whom: string;
  forOne: string;
  /** Drives for the office: their rest is the car's rest too. */
  drives: boolean;
}

export interface MascotNext {
  title: string;
  kind: string;
  /** A private one the reader may not see: nothing is said of it, not even by the picture. */
  hidden: boolean;
  /** When to be there; for a hidden one its start, which is all the page shows. */
  due: Date;
  /** When it is over. */
  end: Date;
}

export interface MascotFacts {
  now: Date;
  /** Of today, cancelled and postponed ones left out. */
  total: number;
  /** Still to come after `next`. */
  after: number;
  next: MascotNext | null;
  /** The next one has begun, or they are there. */
  on: boolean;
  /** Marked as there. */
  arrived: boolean;
  /** Left, and not there yet. */
  going: boolean;
  /** A break on the way, and what it is called. */
  pause: { until: Date; name: string } | null;
  /** When they will be there, once they left. */
  there: Date | null;
  /** So many minutes after the time to be there. */
  late: number;
  /** Kilometres still to go, when known. */
  km: number | null;
  /** When to leave, while nobody has left. */
  leave: Date | null;
  leg: {
    mode: string;
    from: string;
    to: string;
    state: string;
    departsAt: Date;
    arrivesAt: Date;
    /** The programme it goes to, when it is for one. */
    title: string | null;
    /** When to leave for the station or airport; null: not known, or not to be told. */
    leaveBy: Date | null;
    /** The vehicle at the other end: "none", "asked", "ready", "no"; null: nothing to say of one. */
    ride: string | null;
    driver: string | null;
  } | null;
  /** One of today is a death or a funeral: no fun for the rest of the day. */
  grief: boolean;
  /** The first one of tomorrow. */
  tomorrow: { start: string; hidden: boolean; kind: string; title: string } | null;
}

/** What the view says in full: for the server alone, which looks for a recording of it (src/server/voice-lines.ts). */
export interface MascotSaid extends MascotView {
  full: (FullLine | null)[];
}

export interface MascotView {
  scene: Scene;
  /** What matters comes first; from `main` on they are asides: meals, rest, a joke. */
  lines: string[];
  /** So many of them matter. The others are for somebody who keeps the page open for long. */
  main: number;
  /** How each of them is said. */
  acts: Act[];
  /** The address of the recording of each line; null: it is only written. */
  clips: (string | null)[];
  /** What it answers to a tap; none where a joke has no place. */
  taps: string[];
  tapClips: (string | null)[];
  /** On the road and late: everything goes by faster. */
  hurry: boolean;
  /** After sunset. */
  dark: boolean;
  km: number | null;
  /** What it says changes by itself after so many milliseconds. A length and no time: the clock of the phone may be wrong. */
  wait: number;
  /** May be said aloud by itself: never while they are somewhere, and nothing of a private programme. */
  aloud: boolean;
  /** A day of mourning: it only stands there. */
  hush: boolean;
}

/** A visit where nobody smiles: a death, a funeral, a condolence. Told by the title, in both languages. */
const SOLEMN = /അനുശോചന|അനുസ്മരണ|സംസ്കാര ?ച്?ചടങ്ങ|^സംസ്കാരം|ശവ ?സംസ്കാര|ശവസംസ്കാര|മൃതദേഹ|മരണ|മരിച്ച|ചരമ|നിര്യാത|സഞ്ചയന|ഖബറ|കബറടക്ക|അന്ത്യ(?!ോദയ)|ആദരാഞ്ജലി|റീത്ത്|പൊതുദർശന|രക്തസാക്ഷി|condolence|funeral|cremation|burial|homage|obituary|demise|passed away|\bdeath|last rites|mourning|remembrance|memorial (?:meeting|service|day)|martyr|wreath/i;
/** Joiners that cannot be seen are often typed inside such a word. */
export const isSolemn = (title: string) => SOLEMN.test(title.replace(/[\u200b-\u200d\ufeff]/g, "").trim());
/** Where many people come together; anywhere else no crowd is spoken of. */
const CROWD = /സമ്മേളന|പൊതുയോഗ|മഹായോഗ|ജാഥ|റാലി|മാർച്ച്|ധർണ|ഉദ്ഘാടന|സ്വീകരണ|കൺവെൻഷൻ|conference|convention|rally|public meeting|procession|inaugurat|reception|march\b/i;

const MIN = 60_000;
/** The bag is out from this long before the flight or train, and an hour before the road to it. */
const BAG_MIN = 180;
const SET_MIN = 60;
/** What counts down on the road or beside the bag is read again after so long. */
const AGAIN_MIN = 10;
/** So much time before the next one is free time. */
const FREE_MIN = 120;
/** Cut between letters as they are read, never inside one ("പ്പ"). */
const short = (s: string, max = 32) => {
  if (s.length <= max) return s;
  let out = "";
  for (const { segment } of new Intl.Segmenter("ml").segment(s)) {
    if (out.length + segment.length >= max) break;
    out += segment;
  }
  return `${out.trimEnd()}…`;
};

interface Cut {
  short: string;
  whole: string;
}

const THERE: Record<string, Scene> = { parliament: "house", assembly: "house", wedding: "party", function: "party", birthday: "birthday", private: "office" };

/** The leg to speak of: the one they are on, then one not marked, then the next, and one that should be over last. */
export function legToTell<T extends { state: string; departsAt: Date }>(legs: readonly T[]): T | undefined {
  const at = (state: string[]) => legs.filter((l) => state.includes(l.state)).sort((a, b) => a.departsAt.getTime() - b.departsAt.getTime());
  return at(["on", "flying"])[0] ?? at(["unsaid"]).at(-1) ?? at(["ahead"])[0] ?? at(["due"]).at(-1);
}

type Meal = "breakfast" | "lunch" | "lunched" | "tea" | "dinner";
const mealAt = (hour: number): Meal | null => (hour >= 7 && hour < 10 ? "breakfast" : hour >= 12 && hour < 14 ? "lunch" : hour === 14 ? "lunched" : hour >= 16 && hour < 18 ? "tea" : hour >= 19 && hour < 21 ? "dinner" : null);

export function mascotView(f: MascotFacts, who: MascotWho, t: Dictionary): MascotSaid {
  const w = t.mascotSay;
  const today = istDateKey(f.now);
  const hour = istHour(f.now);
  const at = (d: Date) => clockWords(formatTime(d));
  const mins = (n: number) => (n < 60 ? fmt(w.min, { n }) : n % 60 ? fmt(w.hourMin, { h: Math.floor(n / 60), m: n % 60 }) : fmt(w.hour, { h: n / 60 }));
  const n = f.next && !f.next.hidden ? f.next : null;
  /** Cut in the bubble, whole for the voice. */
  const cut = (s: string): Cut => ({ short: short(s), whole: short(s, 100) });
  const title = n ? cut(n.title) : "";
  const solemn = !!n && isSolemn(n.title);
  const leg = f.leg;
  const people = { to: cut(who.to), sir: cut(who.sir), one: who.one, whom: who.whom, for: who.forOne };
  /** The recording of each line said so far: found by the words of the dictionary, not by what was put into them. */
  const clips = new Map<string, string | null>();
  const fulls = new Map<string, FullLine | null>();
  const clip = (text: string, n?: number) => clipOf(w, text, who.locale, who.to, n);
  const say = (text: string, more: Record<string, string | number | Cut> = {}) => {
    const words = Object.entries({ ...people, title, ...more });
    const line = fmt(text, Object.fromEntries(words.map(([k, v]) => [k, typeof v === "object" ? v.short : v])));
    if (!fulls.has(line)) fulls.set(line, fullOf(w, text, who.locale, who.to, fmt(text, Object.fromEntries(words.map(([k, v]) => [k, typeof v === "object" ? v.whole : v])))));
    clips.set(line, clip(text, typeof more.n === "number" ? more.n : undefined));
    return line;
  };
  const acts = new Map<string, Act>();
  /** Marks how a line is said; without a mark it is simply told. */
  const as = (act: Act, line: string) => {
    acts.set(line, act);
    return line;
  };
  /** Another one every hour, and another first one every day. */
  const turn = Math.floor((f.now.getTime() + 330 * MIN) / 3_600_000);
  const pick = <T,>(list: readonly T[], on = 0) => list[(turn + on) % list.length]!;

  const free = !f.next || (!f.on && !f.arrived && !!n && (f.leave ?? n.due).getTime() - f.now.getTime() >= FREE_MIN * MIN);
  // Every moment after which something else is true: at the latest the next full hour, when the greeting or the day may change.
  const bagFrom = leg ? new Date(Math.min(leg.departsAt.getTime() - BAG_MIN * MIN, leg.leaveBy ? leg.leaveBy.getTime() - SET_MIN * MIN : Infinity)) : null;
  const later = [f.leave, f.pause?.until, f.next?.due, f.next?.end, f.there, leg?.departsAt, leg?.arrivesAt, leg?.leaveBy, bagFrom, f.leave && n ? new Date(f.leave.getTime() - FREE_MIN * MIN) : null, new Date((Math.floor((f.now.getTime() + 30 * MIN) / 3_600_000) + 1) * 3_600_000 - 30 * MIN), parseISTDateTime(`${today}T21:00`), parseISTDateTime(`${addDaysKey(today, 1)}T00:00`)].filter((d): d is Date => !!d && d > f.now);
  const wait = Math.min(...later.map((d) => d.getTime() - f.now.getTime()));
  /** A death or a funeral today, tomorrow, or at the end of the journey: nothing is said aloud. */
  const quiet = solemn || f.grief || (!!f.tomorrow && !f.tomorrow.hidden && isSolemn(f.tomorrow.title));
  const legSolemn = solemn || f.grief || (!!leg?.title && isSolemn(leg.title));
  const aloud = !f.on && !quiet && !legSolemn && f.next?.kind !== "private" && f.tomorrow?.kind !== "private";
  const spoken = (all: (string | false | null | undefined)[]) => {
    const lines = all.filter((x): x is string => !!x);
    return { lines, acts: lines.map((x) => acts.get(x) ?? "tell"), clips: lines.map((x) => (clips.has(x) ? clips.get(x)! : clip(x))), full: lines.map((x) => fulls.get(x) ?? null) };
  };
  const view = (scene: Scene, lines: (string | false | null | undefined)[], taps: readonly string[] = [], more: Partial<MascotView> = {}, asides: (string | false | null | undefined)[] = []): MascotSaid => ({
    ...spoken([...lines, ...asides]),
    scene,
    main: lines.filter(Boolean).length,
    taps: solemn || f.grief ? [] : taps.map((x) => say(x)),
    tapClips: solemn || f.grief ? [] : taps.map((x) => clip(x)),
    hurry: false,
    dark: hour >= 19 || hour < 6,
    km: null,
    wait,
    aloud,
    hush: quiet || legSolemn,
    ...more,
  });

  // ---- The flight or train ----
  const legRole = who.leg;
  /** On board themselves: told as "we", everybody else as "they". */
  const aboard = legRole === "member" || legRole === "along";
  const kind = leg?.mode === "flight" ? "flight" : leg?.mode === "train" ? "train" : "other";
  const legWords: Record<string, string | Cut> = leg ? { from: cut(leg.from), place: cut(leg.to), time: at(leg.departsAt), lands: at(leg.arrivesAt), driver: leg.driver ? cut(leg.driver) : "" } : {};
  const legFor = leg?.title ? say(w.legFor, { title: cut(leg.title) }) : null;
  /** The car at the other end, for those who can see to it. */
  const ride = !leg?.ride || leg.ride === "no" || legRole === "member" || legRole === "driver" || legRole === "standby" ? null : legRole === "fetch" ? say(w.fetchAt, legWords) : leg.ride === "ready" ? (leg.driver ? say(w.rideReady, legWords) : null) : say(legRole === "there" ? w.rideCheck : leg.ride === "asked" ? w.rideAsked : w.rideNone, legWords);
  // Never "in the air" only because the clock says so: that is marked.
  if (leg && (leg.state === "flying" || leg.state === "on")) {
    const lands = say(aboard ? w.legLands : w.theyLand, legWords);
    if (legSolemn) return view("calm", [say(w.fromTo, legWords), lands], [], { taps: [] });
    const now = leg.state === "on" ? say(aboard ? w.boarded : w.theyBoarded, legWords) : say(aboard ? w.up[kind] : w.theyUp[kind], legWords);
    const call = leg.state === "flying" && kind === "flight" && (legRole === "leader" || legRole === "office") ? say(w.noCall) : null;
    return view(kind === "flight" ? "fly" : kind === "train" ? "train" : "drive", [now, say(w.fromTo, legWords), lands, legFor, legRole === "along" ? w.markLanded : (ride ?? call)], kind === "flight" ? w.taps.fly : kind === "train" ? w.taps.train : w.taps.drive);
  }

  // ---- On the road ----
  const role = who.trip;
  const mine = role === "member";
  const withThem = mine || role === "along" || role === "driver";
  // On the way to a funeral or a condolence, or having tea before it: quiet, and no fun.
  if (solemn && (f.pause || f.going)) return view("calm", [f.there ? say(w.thereAt, { time: at(f.there) }) : say(withThem ? w.onTheWay : w.theyWay), say(w.nextIs)]);
  if (f.pause) {
    const until = at(f.pause.until);
    return view("tea", [say(withThem ? w.pause : w.theyPause, { what: f.pause.name }), say(w.pauseUntil, { time: until }), n && say(w.thenNext), role === "driver" ? say(w.driver.pause, { time: until }) : role === "along" ? say(w.along.pause, { time: until }) : null], w.taps.tea);
  }
  if (f.going) {
    const gone = f.km !== null && f.km >= 1 && f.there ? say(w.kmLeft, { km: f.km, time: at(f.there) }) : f.there ? say(w.thereAt, { time: at(f.there) }) : null;
    // Whoever drives looks at the road: few words, never hurried, nothing to play with.
    if (role === "driver") return view("drive", [say(w.driver.way), say(w.wayTo), f.late > 0 ? say(w.driver.wayLate, { late: mins(f.late) }) : null], [], { km: f.km, aloud: false, wait: Math.min(wait, AGAIN_MIN * MIN) });
    const late = f.late > 0 ? { late: mins(f.late) } : null;
    const todo = role === "along" ? (late ? w.along.wayLate : w.along.way) : !mine && late ? w.tellThere : null;
    const way = [say(withThem ? w.wayTo : w.theyWay), gone];
    // Late: that first, and what to do about it.
    return view("drive", late ? [as("ask", say(w.willBeLate, late)), todo && say(todo), ...way] : [...way, f.there ? w.inTime : null, todo && say(todo)], late ? w.taps.hurry : w.taps.drive, { hurry: !!late, km: f.km, wait: Math.min(wait, AGAIN_MIN * MIN) });
  }

  // ---- Before the flight or train ----
  if (leg && (leg.state === "ahead" || leg.state === "unsaid")) {
    const ahead = leg.departsAt.getTime() - f.now.getTime();
    if (bagFrom! <= f.now && !f.on && leg.mode !== "car") {
      const set = leg.leaveBy && leg.leaveBy > f.now ? say(kind === "flight" ? w.toAirport : kind === "train" ? w.toStation : w.legSet, { time: at(leg.leaveBy) }) : null;
      if (ahead > 0 && legSolemn) return view("calm", [set, say(w.legAt, legWords), say(w.fromTo, legWords)], [], { taps: [] });
      if (ahead > 0) {
        const left = mins(Math.max(1, Math.round(ahead / MIN)));
        const first = aboard ? say(w.legSoon[kind], legWords) : say(w.theyLeg[kind], legWords);
        return view("bag", [set, legRole === "driver" && say(w.driver.leg), first, say(w.fromTo, legWords), legFor, aboard ? say(w.legIn, { time: left }) : legRole === "driver" ? null : ride], w.taps.bag, { wait: Math.min(wait, AGAIN_MIN * MIN) });
      }
      return view(legSolemn ? "calm" : "bag", [say(w.legSaid, legWords), say(aboard ? w.legMark : w.theyBoardedQ)], [], { taps: [] });
    }
  }

  // ---- There ----
  if (f.on && f.next) {
    if (!n) return view("office", [say(mine ? w.busyNow : w.theyBusy)]);
    const mark = !f.arrived && (role === "along" || role === "driver") ? w.markArrived : null;
    if (solemn) return view("calm", [f.arrived ? w.homage : null, say(w.nowOn), mark]);
    const scene = Object.hasOwn(THERE, n.kind) ? THERE[n.kind]! : "conf";
    // What the place is like is said only once they are marked as there.
    const said = !f.arrived ? null : scene === "house" ? w.inHouse : scene === "birthday" ? w.birthday : scene === "party" ? w.party : scene === "conf" && CROWD.test(n.title) ? w.crowd : null;
    const todo = mark ?? (!f.arrived || mine ? null : role === "driver" ? w.driver.at : role === "along" ? w.along.at : scene === "house" ? (role === "there" ? w.there.house : w.noCallHouse) : null);
    return view(scene, [say(f.arrived && !withThem ? w.theyAt : w.nowOn), todo && say(todo), f.after > 0 && say(f.after === 1 ? w.oneMore : w.more, { n: f.after })], w.taps[scene === "office" ? "office" : scene === "birthday" || scene === "party" ? "party" : scene === "house" ? "house" : "conf"], {}, [said]);
  }

  // ---- Late to leave ----
  if (n && f.leave && f.leave <= f.now) {
    const late = mins(Math.max(1, Math.floor((f.now.getTime() - f.leave.getTime()) / MIN)));
    const time = at(f.leave);
    // Before a funeral nobody is hurried with a red face.
    if (solemn) return view("calm", [say(w.goAt, { time }), mine ? null : say(w.remindQuiet)]);
    // "12 min late" is read again each minute, while somebody looks. Three lines: three faces.
    if (mine) return view("late", [say(w.lateRead, { time }), say(w.lateBy, { late }), say(w.lateGo)], w.taps.late, { wait: MIN });
    return view("late", [say(w.theyLate, { late }), say(w.theyLateFor, { time }), say(w[role].late)], [w.markLeft], { wait: MIN });
  }

  // Its time to arrive is over and nobody marked it: asked, not told.
  if (leg?.state === "due" && !f.on) return view(legSolemn ? "calm" : "bag", [say(aboard ? w.legDue : w.theyDue, legWords), say(w.legMark)], [], { taps: [] });

  // ---- Later today, or nothing any more ----
  const part = hour < 5 ? "night" : hour < 12 ? "morning" : hour < 16 ? "noon" : hour < 19 ? "evening" : "night";
  const greet = as("wave", say(pick(w.greet[part])));
  /** A flight or train later on: the day is not free. */
  const journey = leg?.state === "ahead" ? [say(aboard ? w.legSoon[kind] : w.theyLeg[kind], legWords), say(w.fromTo, legWords), leg.leaveBy && leg.leaveBy > f.now ? say(kind === "flight" ? w.toAirport : kind === "train" ? w.toStation : w.legSet, { time: at(leg.leaveBy) }) : null] : null;
  const meal = !quiet && mealAt(hour) ? as("eat", say(w.meals[mealAt(hour)!])) : null;
  if (f.next) {
    const count = f.total === 1 ? w.oneToday : say(w.today, { n: f.total });
    const day = istDateKey(f.next.due) === today;
    if (!n) return view("office", [greet, count], w.taps.office);
    const go = f.arrived ? null : f.leave ? as("think", say(w.goAt, { time: at(f.leave) })) : day ? as("think", say(w.beThere, { time: at(n.due) })) : null;
    if (solemn) return view("calm", [go ?? say(w.nextIs), count]);
    const todo = f.leave && !f.arrived && (role === "driver" || role === "along" || role === "leader" || role === "standby") ? say(w[role].soon) : null;
    // When to leave comes before everything else (owner, 1 Jan 2027); the page itself says good morning.
    return view("office", [go ?? say(w.nextIs), todo, ...(journey ?? []), count], quiet ? [] : w.taps.office, {}, [free && !quiet && !journey ? say(w.gap) : null, free ? meal : null]);
  }
  const first = f.tomorrow ? (f.tomorrow.hidden ? say(w.tomorrowAt, { time: clockWords(f.tomorrow.start) }) : say(w.tomorrow, { time: clockWords(f.tomorrow.start), title: cut(f.tomorrow.title) })) : w.tomorrowFree;
  const done = f.total === 0 ? w.free : f.total === 1 ? w.oneDone : say(w.done, { n: f.total });
  if (journey) return view("office", legSolemn || quiet ? [say(w.legAt, legWords), journey[1], journey[2]] : [...journey, f.tomorrow ? first : null], quiet ? [] : w.taps.office, {}, legSolemn || quiet ? [] : [meal]);
  if (hour >= 21 || hour < 5) return view("sleep", [hour < 5 ? null : done, hour < 5 ? null : first, say(w.night)], quiet ? [] : w.taps.sleep);
  if (quiet) return view("office", [greet, done, first]);
  // Free time: rest, a meal at its hour, and a joke now and then.
  const rest = as("rest", say(pick(mine ? w.rest.member : who.drives ? w.rest.driver : w.rest.office)));
  return view("office", [greet, done, first], [pick(w.jokes, 1), pick(w.jokes, 2), pick(w.jokes, 3)], {}, [meal, rest, as("laugh", say(pick(w.jokes)))]);
}
