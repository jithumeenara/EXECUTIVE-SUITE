import { createHash } from "node:crypto";
import type { Dictionary } from "@/i18n/dictionaries/en";
import type { Locale } from "@/i18n/locale";
import { oneForm } from "@/lib/honorific";
import { spokenWords } from "@/lib/speech";

// The voice of the mascot (owner, 31 Dec 2026): made beforehand and kept in public/voice, so nothing is sent anywhere
// to be read. A name, a title or a time cannot be known beforehand: such a line is written in full and said without
// it. Made with `npx tsx scripts/mascot-voice.ts` (the list) and the steps in docs/rebuild/UPDATE15.md. Server only.

type Say = Dictionary["mascotSay"];
/** How a line sounds: `tag` of the voice model. */
export type Feel = "happy" | "fear" | "clear";

/** Words the member is called by that have their own recordings; `call` is how it is said to them. */
const CALLED: Record<Locale, { word: string; call: string }[]> = {
  en: [{ word: "Sir", call: "Sir" }, { word: "Madam", call: "Madam" }, { word: "Comrade", call: "Comrade" }],
  ml: [{ word: "സാർ", call: "സാർ" }, { word: "മാഡം", call: "മാഡം" }, { word: "സഖാവ്", call: "സഖാവേ" }],
};
/** Said to the member; everybody else has a name, and hears the line without it. */
const TO_MEMBER = /^(greet|meals|gap|legSoon|lateRead|lateGo|rest\.member|night)(\.|$)/;

/** So many programmes have their own recording. */
const COUNTS: Record<Locale, string[]> = {
  en: ["two", "three", "four", "five", "six", "seven", "eight"],
  ml: ["രണ്ട്", "മൂന്ന്", "നാല്", "അഞ്ച്", "ആറ്", "ഏഴ്", "എട്ട്"],
};

/** Never aloud: while they are somewhere, beside a wheel, or on a quiet visit. And places, which are only written. */
const SILENT = /^(min|hour|hourMin|fromTo|busyNow|theyBusy|homage|inHouse|birthday|party|crowd|nowOn|theyAt|noCallHouse|oneMore|more|markArrived|onTheWay|remindQuiet|driver\.(way|wayLate|at)|along\.at|there\.house)$/;

/** What is said where the written line holds a name, a title, a place or a time. Every other line is said as it is written. */
const SPOKEN: Record<Locale, Record<string, string>> = {
  en: {
    oneToday: "One programme today.",
    today: "{n} programmes today.",
    todayMany: "Many programmes today!",
    nextIs: "This is the next programme.",
    goAt: "The time to leave for the next programme is written here.",
    beThere: "The time to be at the next programme is written here.",
    theyWay: "On the way to the next programme.",
    wayTo: "On the way to the next programme.",
    kmLeft: "Not there yet. There is more road to go.",
    thereAt: "The time of arrival is written here.",
    willBeLate: "Oh no, this will be late!",
    pause: "Aah! A little break.",
    theyPause: "Having a little break now.",
    pauseUntil: "After the break, on we go again.",
    thenNext: "And then, the next programme.",
    boarded: "On board! Off we go.",
    theyBoarded: "They are on board now.",
    "theyUp.flight": "They are on the flight now.",
    "theyUp.train": "They are on the train now.",
    "theyUp.other": "They are on the way now.",
    legLands: "This is when we arrive.",
    theyLand: "This is when they arrive.",
    legFor: "This journey is for a programme.",
    noCall: "A call will not reach them now. Send a message.",
    fetchAt: "You are the one to fetch them. Be there a little early.",
    rideReady: "The car over there is arranged.",
    rideCheck: "Is the car over there ready? Please check.",
    rideAsked: "A car was asked for over there, but it is not confirmed yet.",
    rideNone: "No car is arranged over there yet.",
    "legSoon.flight": "There is a flight to catch, {to}!",
    "legSoon.train": "There is a train to catch, {to}!",
    "legSoon.other": "There is a journey ahead, {to}!",
    "theyLeg.flight": "There is a flight to catch!",
    "theyLeg.train": "There is a train to catch!",
    "theyLeg.other": "There is a journey ahead!",
    legAt: "This is when it leaves.",
    toAirport: "The time to leave for the airport is written here.",
    toStation: "The time to leave for the station is written here.",
    legSet: "The time to set out is written here.",
    legIn: "The journey is coming up. Is the ticket in the bag?",
    legSaid: "The time to depart is over.",
    theyBoardedQ: "Are they on board? If you know, mark it.",
    legDue: "We should be there by now.",
    theyDue: "They should be there by now.",
    lateRead: "{to}, the time to leave is over. What time is it now?",
    lateBy: "Oh no! We are late!",
    lateGo: "Quick, {to}! They are waiting for us!",
    theyLate: "Hello! It is late, time to leave!",
    theyLateFor: "The time to leave for the next programme is over.",
    "driver.late": "Bring the car round, and remind them!",
    "driver.pause": "Be ready with the car after the break.",
    "along.late": "Remind them, and let us go!",
    "along.pause": "After the break, remind them.",
    "fetch.late": "Please call and remind them.",
    "leader.late": "Please call and remind them.",
    "office.late": "Please call and remind them.",
    "there.late": "Tell them there: we will be a little late.",
    "leader.soon": "Please remind them a little before.",
    done: "All the programmes of today are over.",
    "rest.office.0": "Time to rest now. You too!",
    "rest.office.1": "Free time! Take a breath.",
    tomorrow: "And this is the first programme of tomorrow.",
    tomorrowAt: "Tomorrow starts at this time.",
  },
  ml: {
    today: "ഇന്ന് {n} പരിപാടികൾ ഉണ്ട്.",
    todayMany: "ഇന്ന് ഒരുപാട് പരിപാടികൾ ഉണ്ട്!",
    nextIs: "അടുത്ത പരിപാടി ഇതാണ്.",
    goAt: "അടുത്ത പരിപാടിക്ക് ഇറങ്ങേണ്ട സമയം ഇവിടെ എഴുതിയിട്ടുണ്ട്.",
    beThere: "അടുത്ത പരിപാടിക്ക് എത്തേണ്ട സമയം ഇവിടെ എഴുതിയിട്ടുണ്ട്.",
    theyWay: "അടുത്ത പരിപാടിയിലേക്കുള്ള യാത്രയിലാണ്.",
    wayTo: "അടുത്ത പരിപാടിയിലേക്കാണ് യാത്ര.",
    kmLeft: "എത്തിയിട്ടില്ല. ഇനിയും ദൂരമുണ്ട്.",
    thereAt: "ഏകദേശം ഈ സമയത്ത് എത്തും.",
    willBeLate: "അയ്യോ, വൈകുമല്ലോ!",
    pause: "ഹാ! ഒരു ചെറിയ ഇടവേള.",
    theyPause: "ഇപ്പോൾ ഒരു ചെറിയ ഇടവേളയിലാണ്.",
    pauseUntil: "ഇടവേള കഴിഞ്ഞ് വീണ്ടും യാത്ര.",
    thenNext: "അത് കഴിഞ്ഞ് അടുത്ത പരിപാടി.",
    boarded: "കയറി! ഇനി യാത്ര തുടങ്ങാം.",
    theyBoarded: "കയറിക്കഴിഞ്ഞു. ഇനി പുറപ്പെടും.",
    "up.train": "കൂ കൂ! ട്രെയിനിലാണ്!",
    "theyUp.flight": "ഇപ്പോൾ ഫ്ലൈറ്റിലാണ്.",
    "theyUp.train": "ഇപ്പോൾ ട്രെയിനിലാണ്.",
    "theyUp.other": "ഇപ്പോൾ യാത്രയിലാണ്.",
    legLands: "ഈ സമയത്ത് അവിടെ എത്തും.",
    theyLand: "ഈ സമയത്ത് അവിടെ എത്തും.",
    legFor: "ഒരു പരിപാടിക്കുള്ള യാത്രയാണ്.",
    noCall: "ഇപ്പോൾ വിളിച്ചാൽ കിട്ടില്ല. മെസ്സേജ് അയക്കൂ.",
    fetchAt: "കൂട്ടാൻ പോകേണ്ടത് നിങ്ങളാണ്. നേരത്തെ അവിടെ എത്തൂ.",
    rideReady: "അവിടെ വണ്ടി റെഡിയാണ്.",
    rideCheck: "അവിടെ വണ്ടി റെഡിയാണോ? ഒന്ന് നോക്കൂ.",
    rideAsked: "അവിടെ വണ്ടി പറഞ്ഞിട്ടുണ്ട്, ഉറപ്പായിട്ടില്ല.",
    rideNone: "അവിടെ വണ്ടി ഏർപ്പാടാക്കിയിട്ടില്ല.",
    "legSoon.flight": "ഫ്ലൈറ്റുണ്ട്, {to}!",
    "legSoon.train": "ട്രെയിനുണ്ട്, {to}!",
    "legSoon.other": "യാത്രയുണ്ട്, {to}!",
    "theyLeg.flight": "ഫ്ലൈറ്റുണ്ട്!",
    "theyLeg.train": "ട്രെയിനുണ്ട്!",
    "theyLeg.other": "യാത്രയുണ്ട്!",
    legAt: "ഈ സമയത്ത് പുറപ്പെടും.",
    toAirport: "എയർപോർട്ടിലേക്ക് ഇറങ്ങേണ്ട സമയം ഇവിടെ എഴുതിയിട്ടുണ്ട്.",
    toStation: "സ്റ്റേഷനിലേക്ക് ഇറങ്ങേണ്ട സമയം ഇവിടെ എഴുതിയിട്ടുണ്ട്.",
    legSet: "ഇറങ്ങേണ്ട സമയം ഇവിടെ എഴുതിയിട്ടുണ്ട്.",
    legIn: "യാത്രയ്ക്ക് സമയമാകുന്നു. ടിക്കറ്റ് എടുത്തോ?",
    legSaid: "പുറപ്പെടേണ്ട സമയം കഴിഞ്ഞു.",
    theyBoardedQ: "കയറിയോ? അറിയാമെങ്കിൽ മാർക്ക് ചെയ്യൂ.",
    legDue: "ഇപ്പോൾ അവിടെ എത്തേണ്ട സമയമായി.",
    theyDue: "ഇപ്പോൾ അവിടെ എത്തേണ്ട സമയമായി.",
    lateRead: "{to}, ഇറങ്ങേണ്ട സമയം കഴിഞ്ഞു. ഇപ്പോൾ സമയം എത്രയായി?",
    lateBy: "അയ്യോ! വൈകിപ്പോയി!",
    lateGo: "വേഗം ഇറങ്ങാം, {to}! അവർ കാത്തിരിക്കുന്നു.",
    theyLate: "ഹലോ! ഇറങ്ങാൻ വൈകുന്നു!",
    theyLateFor: "അടുത്ത പരിപാടിക്ക് ഇറങ്ങേണ്ട സമയം കഴിഞ്ഞു.",
    "driver.late": "വണ്ടി മുന്നിലേക്ക് എടുക്കൂ. ഒന്ന് ഓർമ്മിപ്പിക്കൂ!",
    "driver.pause": "വണ്ടി എടുക്കാൻ റെഡിയായി ഇരിക്കൂ.",
    "along.late": "ഒന്ന് ഓർമ്മിപ്പിക്കൂ. വേഗം ഇറങ്ങാം!",
    "along.pause": "ഇടവേള കഴിയുമ്പോൾ ഒന്ന് ഓർമ്മിപ്പിക്കൂ.",
    "fetch.late": "ഒന്ന് വിളിച്ച് ഓർമ്മിപ്പിക്കൂ.",
    "leader.late": "ഒന്ന് വിളിച്ച് ഓർമ്മിപ്പിക്കൂ.",
    "office.late": "ഒന്ന് വിളിച്ച് ഓർമ്മിപ്പിക്കൂ.",
    "there.late": "അല്പം വൈകും എന്ന് അവിടെ അറിയിക്കൂ.",
    "leader.soon": "അല്പം മുമ്പേ ഒന്ന് ഓർമ്മിപ്പിക്കൂ.",
    done: "ഇന്നത്തെ പരിപാടികളെല്ലാം കഴിഞ്ഞു.",
    "rest.office.0": "ഇനി റെസ്റ്റ് എടുക്കാം. നിങ്ങൾക്കും!",
    "rest.office.1": "ഒഴിവുള്ള നേരമാണ്. ഒന്ന് ശ്വാസം വിടാം.",
    tomorrow: "നാളത്തെ ആദ്യത്തെ പരിപാടി ഇതാണ്.",
    tomorrowAt: "നാളെ ഈ സമയത്ത് തുടങ്ങും.",
    // The model reads these better in whole words.
    "taps.sleep.0": "മ്... അഞ്ച് മിനിറ്റ് കൂടി.",
    "taps.sleep.1": "ശ്ശ്... ഉറങ്ങുകയാണ്.",
    "taps.house.0": "ശ്ശ്... സഭ നടക്കുകയാണ്.",
  },
};

function* leaves(o: unknown, path = ""): Generator<[string, string]> {
  if (typeof o === "string") yield [path, o];
  else for (const [k, v] of Object.entries(o as object)) yield* leaves(v, path ? `${path}.${k}` : k);
}
/** Where each written line stands in the dictionary; the same words may stand in more places than one. */
const places = new WeakMap<object, Map<string, string[]>>();
function pathsOf(w: Say, template: string): string[] {
  let m = places.get(w);
  if (!m) {
    m = new Map();
    for (const [p, v] of leaves(w)) m.set(v, [...(m.get(v) ?? []), p]);
    places.set(w, m);
  }
  return m.get(template) ?? [];
}

const bare = (s: string) => s.replace(/^\{to\},\s*/, "").replace(/,?\s*\{to\}/, "");
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function spokenAt(path: string, template: string, locale: Locale, to: string, n?: number): string | null {
  if (SILENT.test(path)) return null;
  let text = SPOKEN[locale][path] ?? template;
  if (path === "today") {
    const count = COUNTS[locale][(n ?? 0) - 2];
    text = count ? upper(text.replace("{n}", count)) : SPOKEN[locale].todayMany!;
  }
  const word = TO_MEMBER.test(path) ? CALLED[locale].find((c) => oneForm(c.word) === oneForm(to)) : undefined;
  text = word ? text.replace("{to}", word.call) : upper(bare(text));
  // A place that nobody thought of here: better nothing than a wrong word.
  return text.includes("{") ? null : text;
}

/** Raise it when lines are recorded anew: phones keep a file of the same name for a year. */
const TAKE = 1;
const fileOf = (locale: Locale, text: string) => createHash("sha256").update(`${TAKE}:${locale}:${text}`).digest("hex").slice(0, 16);

/** Changes every minute or so: a recording of its own would come too late. */
const PASSING = /^(theyLate|lateBy|willBeLate|kmLeft|thereAt|legIn|pauseUntil|(driver|along)\.pause|done|today)$/;

export interface FullLine {
  text: string;
  feel: Feel;
}
/** The whole line with its names, titles and times, where the recording made beforehand leaves them out; else null. */
export function fullOf(w: Say, template: string, locale: Locale, to: string, line: string): FullLine | null {
  for (const p of pathsOf(w, template)) {
    const text = spokenAt(p, template, locale, to);
    if (!text) continue;
    const known = !SPOKEN[locale][p] && !(template.includes("{to}") && text === upper(bare(template)));
    const all = known || PASSING.test(p) || !template.includes("{") ? "" : spokenWords(line, locale);
    return all ? { text: all, feel: feelOf(p) } : null;
  }
  return null;
}

/** The address of the recording of a written line, by its words in the dictionary; null: written only. */
export function clipOf(w: Say, template: string, locale: Locale, to: string, n?: number): string | null {
  for (const p of pathsOf(w, template)) {
    const text = spokenAt(p, template, locale, to, n);
    if (text) return `/voice/${fileOf(locale, text)}.mp3`;
  }
  return null;
}

const feelOf = (path: string): Feel => (/^(late|theyLate|willBeLate|taps\.(hurry|late)|(driver|along|fetch|there|leader|office)\.late)/.test(path) ? "fear" : /^(rest|night|gap|taps\.sleep|legSaid|theyBoardedQ|legDue|theyDue|noCall|ride|done|oneDone|tomorrow)/.test(path) ? "clear" : "happy");

/** Every recording there has to be. */
export function allClips(w: Say, locale: Locale): { file: string; text: string; feel: Feel; path: string }[] {
  const out = new Map<string, { file: string; text: string; feel: Feel; path: string }>();
  for (const [path, template] of leaves(w)) {
    const words = TO_MEMBER.test(path) ? [...CALLED[locale].map((c) => c.word), ""] : [""];
    const counts = path === "today" ? [...COUNTS[locale].map((_, i) => i + 2), 99] : [undefined];
    for (const to of words)
      for (const n of counts) {
        const text = spokenAt(path, template, locale, to, n);
        if (text && !out.has(text)) out.set(text, { file: fileOf(locale, text), text, feel: feelOf(path), path });
      }
  }
  return [...out.values()];
}
