"use client";

import { useFormStatus } from "react-dom";
import { setLanguage } from "@/i18n/actions";
import { useLocale, useT } from "@/i18n/client";

function Choice({ value, label, lang }: { value: "en" | "ml"; label: string; lang: string }) {
  const current = useLocale();
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="locale" value={value} lang={lang} aria-pressed={current === value} disabled={pending}>
      {label}
    </button>
  );
}

/** EN | മ. Sets only this browser's language; the page re-renders in place. */
export function LanguageToggle() {
  const t = useT();
  return (
    <form action={setLanguage} className="lang" role="group" aria-label={t.common.language}>
      <Choice value="en" label="EN" lang="en" />
      <Choice value="ml" label="മ" lang="ml" />
    </form>
  );
}
