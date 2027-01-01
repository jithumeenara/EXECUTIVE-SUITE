import type { Locale } from "@/i18n/locale";

// A written line as somebody would say it: times and small numbers in words, no quotation marks. Pure.

const ML_ONES = ["", "ഒന്ന്", "രണ്ട്", "മൂന്ന്", "നാല്", "അഞ്ച്", "ആറ്", "ഏഴ്", "എട്ട്", "ഒമ്പത്", "പത്ത്", "പതിനൊന്ന്", "പന്ത്രണ്ട്", "പതിമൂന്ന്", "പതിനാല്", "പതിനഞ്ച്", "പതിനാറ്", "പതിനേഴ്", "പതിനെട്ട്", "പത്തൊമ്പത്"];
const ML_TENS = ["", "", "ഇരുപത്", "മുപ്പത്", "നാല്പത്", "അമ്പത്", "അറുപത്", "എഴുപത്", "എൺപത്", "തൊണ്ണൂറ്"];
/** The ones as they stand after "ഇരുപത്തി". */
const ML_AFTER = ["", "യൊന്ന്", "രണ്ട്", "മൂന്ന്", "നാല്", "യഞ്ച്", "യാറ്", "യേഴ്", "യെട്ട്", "യൊമ്പത്"];
const EN_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 1 to 99 in words. */
export function numberWords(n: number, locale: Locale): string {
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  if (locale === "en") return n < 20 ? EN_ONES[n]! : ones ? `${EN_TENS[tens]}-${EN_ONES[ones]}` : EN_TENS[tens]!;
  if (n < 20) return ML_ONES[n]!;
  if (!ones) return ML_TENS[tens]!;
  // "തൊണ്ണൂറ്" and "തൊണ്ണൂറ്റി…": the others end with ത്.
  return `${tens === 9 ? "തൊണ്ണൂറ്റി" : `${ML_TENS[tens]}തി`}${ML_AFTER[ones]}`;
}

/** Every number word ends with ്, which another ending takes the place of. */
const end = (word: string, ending: string) => word.replace(/്$/, ending);

/** Hours 0 to 23: "രാവിലെ ഒമ്പതേമുക്കാലിന്", "nine forty-five in the morning". */
export function timeWords(h: number, m: number, locale: Locale): string {
  const hour = h % 12 || 12;
  if (locale === "en") {
    if (h === 12 && !m) return "twelve noon";
    if (!h && !m) return "midnight";
    const part = h < 12 ? "in the morning" : h < 16 ? "in the afternoon" : h < 20 ? "in the evening" : "at night";
    return `${numberWords(hour, "en")}${m ? ` ${m < 10 ? "oh " : ""}${numberWords(m, "en")}` : ""} ${part}`;
  }
  const part = h < 1 ? "രാത്രി" : h < 6 ? "പുലർച്ചെ" : h < 12 ? "രാവിലെ" : h < 16 ? "ഉച്ചയ്ക്ക്" : h < 19 ? "വൈകുന്നേരം" : "രാത്രി";
  const word = numberWords(hour, "ml");
  const at = m === 0 ? `${word} മണിക്ക്` : m === 15 ? end(word, "േകാലിന്") : m === 30 ? end(word, "രയ്ക്ക്") : m === 45 ? end(word, "േമുക്കാലിന്") : `${word} ${end(numberWords(m, "ml"), "ിന്")}`;
  return `${part} ${at}`;
}

/** So long a line may be, and no longer: half a minute of speech. */
export const LONGEST = 240;

export function spokenWords(line: string, locale: Locale): string {
  return line
    .normalize("NFC")
    .replace(/\b(\d{1,2}):([0-5]\d) ?(AM|PM)(?:-ന്)?/g, (all, h: string, m: string, half: string) => (Number(h) < 1 || Number(h) > 12 ? all : timeWords((Number(h) % 12) + (half === "PM" ? 12 : 0), Number(m), locale)))
    .replace(/(?<![\d.,/:-])(\d{1,2})-ാം/g, (all, n: string) => (Number(n) ? end(numberWords(Number(n), "ml"), "ാം") : all))
    .replace(/(?<![\d.,/:-])([1-9]\d?)(?![\d.,/:-]*\d)(?!(?:st|nd|rd|th)\b)/g, (_, n: string) => numberWords(Number(n), locale))
    // The voice model reads words in < > as orders: only letters, numbers and plain marks go to it.
    .replace(/[^\p{L}\p{M}\p{N}\u200c\u200d .,!?'&/:-]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,!?:])/g, "$1")
    .trim()
    .slice(0, LONGEST);
}
