// "Another time" (REBUILD.md 7): reads what a person typed, such as "25", "1 മണിക്കൂർ 20 മിനിറ്റ്" or
// "2 ആഴ്ച". Pure. Anything unclear is null: the bot asks again and nothing is changed.

export type SnoozeUnit = "minutes" | "days";
export const SNOOZE_MAX: Record<SnoozeUnit, number> = { minutes: 720, days: 365 };

const MINUTE = ["മിനിറ്റ്", "മിനിറ്റ", "മിനിട്ട്", "മിനുട്ട്", "മിനുറ്റ്", "മിനിട്ടു", "മിനിറ്റു", "min", "mins", "minute", "minutes", "m"];
const HOUR = ["മണിക്കൂർ", "മണിക്കൂര്", "hour", "hours", "hr", "hrs", "h"];
const DAY = ["ദിവസം", "ദിവസ", "day", "days", "d"];
const WEEK = ["ആഴ്ച", "ആഴ്ച്ച", "week", "weeks", "w"];
/** Each unit counted in minutes or in days, whichever is asked for. */
const UNITS: Record<SnoozeUnit, [string[], number][]> = {
  minutes: [
    [HOUR, 60],
    [MINUTE, 1],
  ],
  days: [
    [WEEK, 7],
    [DAY, 1],
  ],
};
const NUMBERS: Record<string, number> = { ഒരു: 1, ഒന്ന്: 1, രണ്ട്: 2, മൂന്ന്: 3, one: 1, a: 1, an: 1, two: 2, three: 3 };
/** Words around the time that change nothing. */
const EXTRA = new Set(["കൂടി", "മതി", "വേണം", "കഴിഞ്ഞ്", "more", "and", "please"]);

function clean(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/ര്\u200d/g, "ർ") // the older way of typing ർ
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[൦-൯]/g, (c) => String(c.charCodeAt(0) - 0x0d66))
    .toLowerCase()
    .replace(/[,.!]+(?=\s|$)/g, " ")
    .replace(/(\d)(?=[^\d\s])/g, "$1 ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Minutes (1–720) or days (1–365), or null when it is not clear. */
export function readSnooze(raw: string, unit: SnoozeUnit): number | null {
  if (raw.length > 60) return null;
  const text = clean(raw);
  // "അര മണിക്കൂർ" and "half an hour" are common enough to know.
  if (unit === "minutes" && /^(അര മണിക്കൂർ|അരമണിക്കൂർ|half an hour|half hour)( കൂടി| മതി| more)?$/.test(text)) return 30;
  const words = text.split(" ").filter((w) => w && !EXTRA.has(w));
  if (words.length === 0 || words.length > 4) return null;
  const numberOf = (w: string) => (/^\d{1,4}$/.test(w) ? Number(w) : Object.hasOwn(NUMBERS, w) ? NUMBERS[w] : null);
  let total: number;
  if (words.length === 1) {
    if (!/^\d{1,4}$/.test(words[0])) return null;
    total = Number(words[0]);
  } else {
    if (words.length % 2) return null;
    total = 0;
    let last = Infinity;
    for (let i = 0; i < words.length; i += 2) {
      const n = numberOf(words[i]);
      const size = UNITS[unit].find(([names]) => names.includes(words[i + 1]))?.[1];
      // Largest first and each only once: "20 min 1 hour 5 min" is a slip.
      if (n === null || size === undefined || size >= last) return null;
      total += n * size;
      last = size;
    }
  }
  return total >= 1 && total <= SNOOZE_MAX[unit] ? total : null;
}
