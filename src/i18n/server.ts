import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "./locale";
import { en, type Dictionary } from "./dictionaries/en";
import { ml } from "./dictionaries/ml";
import { withKinds } from "@/lib/kinds";
import { withTitle } from "@/lib/member-title";
import { kindRows } from "@/server/kinds";
import { getMember } from "@/server/member";

const DICTIONARIES: Record<Locale, Dictionary> = { en, ml };

/** The language chosen in this browser (cookie), else English. Reading it makes the render dynamic. */
export async function getLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

export function dictionaryFor(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}

const theMember = cache(getMember);

/** The words of one language with the office's own programme types in them, and MP or MLA once the member is added. */
export async function wordsFor(locale: Locale): Promise<Dictionary> {
  return withTitle(withKinds(dictionaryFor(locale), await kindRows()), await theMember());
}

/** The words for this request: `const t = await getDictionary()`. */
export async function getDictionary(): Promise<Dictionary> {
  return wordsFor(await getLocale());
}
