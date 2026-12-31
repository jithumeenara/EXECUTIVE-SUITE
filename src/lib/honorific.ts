// How the member is spoken to and about (owner, 30 Dec 2026): Sir, Madam, or a word of the office's own such as
// "Comrade". Kept in member.honorific as "sir", "madam" or "own:<Malayalam>|<English>". Pure.
import type { Locale } from "@/i18n/locale";

export const HONORIFICS = ["sir", "madam"] as const;
export type Honorific = (typeof HONORIFICS)[number] | `own:${string}|${string}`;

/** One word or a few: letters of any script, spaces, a full stop or a hyphen. No sign that means something elsewhere. */
const WORD = /^[\p{L}\p{M}][\p{L}\p{M}\u200c\u200d .-]{0,29}$/u;
/** The chillu letters as older keyboards write them, in the one form the app uses. */
const CHILLU: Record<string, string> = { "ണ": "ൺ", "ന": "ൻ", "ര": "ർ", "ല": "ൽ", "ള": "ൾ" };
export const oneForm = (v: string) => v.normalize("NFC").replace(/([ണനരലള])\u0d4d\u200d/g, (_, c: string) => CHILLU[c]!);
// A full stop inside a word would make a web address of it, which Telegram turns into a link.
export const isOwnWord = (v: string) => WORD.test(v) && !/\.[^ ]/.test(v);
const parts = (h: string): [string, string] | null => {
  if (!h.startsWith("own:")) return null;
  const [ml, en, more] = h.slice(4).split("|");
  return ml && en && more === undefined && isOwnWord(ml) && isOwnWord(en) ? [ml, en] : null;
};
export const isHonorific = (v: unknown): v is Honorific => typeof v === "string" && ((HONORIFICS as readonly string[]).includes(v) || parts(v) !== null);
/** The office's own word; one language may stand for both. Null: not a word. */
export function ownHonorific(ml: string, en: string): Honorific | null {
  const h = `own:${oneForm(ml || en)}|${oneForm(en || ml)}` as const;
  return isHonorific(h) ? h : null;
}
/** What the form shows for it. */
export const ownWords = (h: Honorific | null | undefined): { ml: string; en: string } => {
  const p = h ? parts(h) : null;
  return { ml: p?.[0] ?? "", en: p?.[1] ?? "" };
};

const WORDS: Record<Locale, Record<(typeof HONORIFICS)[number], string>> = { en: { sir: "Sir", madam: "Madam" }, ml: { sir: "സാർ", madam: "മാഡം" } };
/** "Sir", "മാഡം", "സഖാവ്". */
export function honorWord(h: Honorific, locale: Locale): string {
  const own = parts(h);
  return own ? own[locale === "ml" ? 0 : 1] : WORDS[locale][h === "madam" ? "madam" : "sir"];
}

/** [ending of the word, "to call him", "for him"]; the ending itself is taken off first where it changes. */
const CASES: [RegExp, string, string][] = [
  [/ർ$/, "റിനെ", "റിന്"],
  [/ം$/, "ത്തിനെ", "ത്തിന്"],
  [/ൻ$/, "നെ", "ന്"],
  [/ൺ$/, "ണിനെ", "ണിന്"],
  [/ൽ$/, "ലിനെ", "ലിന്"],
  [/ൾ$/, "ളെ", "ൾക്ക്"],
  [/്$/, "ിനെ", "ിന്"],
  [/(?<=[ിീ])$/, "യെ", "ക്ക്"],
  [/(?<=[െേൈ])$/, "യെ", "യ്ക്ക്"],
  [/(?<=[ുൂൊോൗ])$/, "വിനെ", "വിന്"],
  [/(?<=[\u0d05-\u0d3aാ])$/, "യെ", "യ്ക്ക്"],
];
/** The Malayalam word as the one who is called ("സാറിനെ") or for whom ("സാറിന്"); a word in other letters gets it after a hyphen. */
export function mlCase(word: string, which: "to" | "for"): string {
  const w = oneForm(word).replace(/[\u200c\u200d]+$/, "");
  for (const [end, to, forWhom] of CASES) if (end.test(w)) return w.replace(end, which === "to" ? to : forWhom);
  return `${w}-${which === "to" ? "നെ" : "ന്"}`;
}

/** Words that stand before a name; every other one follows it: "സഖാവ് മനോജ്", but "മനോജ് സാർ". */
const BEFORE = /^(?:സഖാവ്|സ|ശ്രീ|ശ്രീമതി|ഡോ|ഡോക്ടർ|അഡ്വ|അഡ്വക്കേറ്റ്|മിസ്റ്റർ|comrade|com|dr|doctor|adv|advocate|shri|sri|smt|mr|mrs|ms|prof|professor)\.?$/i;
/** Letters read out, as people put them before a name: "എസ്. മനോജ്". */
const LETTER_NAMES = /^(?:എസ്|എൻ|എൽ|എഫ്|ആർ|എച്ച്|എക്സ്|ഇസഡ്|ഡബ്ല്യു)$/;
/** The name somebody is called by: no initials and no title. */
export function callName(name: string): string {
  const words = name.normalize("NFC").trim().split(/[\s.]+/).filter(Boolean);
  const real = words.find((w) => !BEFORE.test(w) && !LETTER_NAMES.test(w) && (/^[\u0d00-\u0d7f\u200c\u200d]+$/.test(w) ? [...w].filter((c) => /[\p{L}]/u.test(c)).length > 1 : w.length > 2));
  return real ?? name.trim();
}
/** The member as others hear of them: "മനോജ് സാർ", "Comrade Manoj". */
export function nameWithHonor(name: string, h: Honorific, locale: Locale): string {
  const word = honorWord(h, locale);
  const called = callName(name);
  return !called ? word : BEFORE.test(word) ? `${word} ${called}` : `${called} ${word}`;
}
