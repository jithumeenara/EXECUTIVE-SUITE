"use client";

import { createContext, use, type ReactNode } from "react";
import type { Locale } from "./locale";
import type { Dictionary } from "./dictionaries/en";

// No dictionary is imported here: the words come from the server through the provider, so a
// browser downloads only the language it shows.
const I18n = createContext<{ locale: Locale; t: Dictionary } | null>(null);

export function LanguageProvider({ locale, t, children }: { locale: Locale; t: Dictionary; children: ReactNode }) {
  return <I18n value={{ locale, t }}>{children}</I18n>;
}

function useWords() {
  const value = use(I18n);
  if (!value) throw new Error("useT() needs <LanguageProvider> above it.");
  return value;
}

export function useT(): Dictionary {
  return useWords().t;
}

export function useLocale(): Locale {
  return useWords().locale;
}
