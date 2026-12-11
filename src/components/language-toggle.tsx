"use client";

import { useTransition } from "react";
import { cn } from "@/components/ui";
import { setLanguage } from "@/i18n/actions";
import { useLocale, useT } from "@/i18n/client";
import { LOCALES } from "@/i18n";

/**
 * EN | മ switch: one tap changes the app's language. Quiet on purpose (no coloured block):
 * the chosen language is just darker and bold.
 */
export function LanguageToggle({ className, compact = false }: { className?: string; compact?: boolean }) {
  const locale = useLocale();
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <div role="group" aria-label={t.lang.label} className={cn("inline-flex h-9 shrink-0 items-center text-sm", pending && "opacity-60", className)}>
      {LOCALES.map((l, i) => (
        <span key={l} className="flex items-center">
          {i > 0 && <span className="text-line-strong" aria-hidden="true">|</span>}
          <button
            type="button"
            lang={l}
            aria-pressed={locale === l}
            aria-label={l === "en" ? t.lang.en : t.lang.ml}
            disabled={pending}
            onClick={() => {
              if (locale === l) return;
              start(async () => {
                const fd = new FormData();
                fd.set("locale", l);
                await setLanguage(fd);
              });
            }}
            className={cn(
              "grid h-9 place-items-center rounded-md transition-colors pointer-coarse:h-[44px]",
              compact ? "min-w-8 px-1.5 pointer-coarse:min-w-[40px]" : "min-w-9 px-2",
              locale === l ? "font-bold text-ink" : "font-medium text-muted hover:text-ink",
              l === "ml" && "text-[1.0625rem] leading-none",
            )}
          >
            {l === "en" ? "EN" : "മ"}
          </button>
        </span>
      ))}
    </div>
  );
}
