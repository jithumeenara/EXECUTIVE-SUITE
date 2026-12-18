"use client";

import { createContext, use, type ReactNode } from "react";
import { DEFAULT_LOCALE, type Locale } from "./index";
import type { ClientDictionary } from "./dictionaries/en";

// No dictionary is imported here: the words come only from the server (LanguageProvider), already
// without what only the Global Administrator may read (src/i18n/client-words.ts). A built-in copy
// would put every word into the files every browser downloads.
type Refusals = ClientDictionary["refusals"];
const I18n = createContext<{ locale: Locale; t: ClientDictionary; english: Refusals } | null>(null);

/**
 * Gives client components the words for the chosen language (set by the server from the cookie), and
 * the English refusals, filtered the same way, to recognise a server answer (src/lib/refusal-words.ts).
 */
export function I18nProvider({ locale, t, english, children }: { locale: Locale; t: ClientDictionary; english: Refusals; children: ReactNode }) {
  return <I18n value={{ locale, t, english }}>{children}</I18n>;
}

function useWords() {
  const value = use(I18n);
  if (!value) throw new Error("useT() needs <LanguageProvider> above it (src/i18n/provider.tsx).");
  return value;
}

export function useT(): ClientDictionary {
  return useWords().t;
}

/** The English refusals the server answers with, to find their words in the page's language. */
export function useEnglishRefusals(): Refusals {
  return useWords().english;
}

export function useLocale(): Locale {
  return useWords().locale ?? DEFAULT_LOCALE;
}
