"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/components/ui";
import { useT } from "@/i18n/client";
import { parseTheme, THEME_EVENT, THEME_KEY, THEMES, type Theme } from "@/lib/theme";

// Used only when the browser refuses to store (private window): the choice then lasts for this visit.
let unsaved: Theme | null = null;

function read(): Theme {
  try {
    return unsaved ?? parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return unsaved ?? "system";
  }
}

function choose(theme: Theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
    unsaved = null;
  } catch {
    unsaved = theme;
  }
  // The script in the root layout (src/lib/theme.ts) puts it on the page.
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: unsaved }));
}

function subscribe(changed: () => void) {
  window.addEventListener(THEME_EVENT, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(THEME_EVENT, changed);
    window.removeEventListener("storage", changed);
  };
}

const ICON = { system: Monitor, light: Sun, dark: Moon } as const;

/** System | Light | Dark: one tap changes this browser at once, nothing is sent to the server. */
export function ThemePicker({ className }: { className?: string }) {
  const t = useT();
  // On the server the choice is not known: no button is marked until the page is running.
  const theme = useSyncExternalStore(subscribe, read, () => null);
  return (
    <div role="group" aria-label={t.theme.label} className={cn("grid grid-cols-3 gap-1 rounded-xl border border-line bg-canvas p-1", className)}>
      {THEMES.map((o) => {
        const Icon = ICON[o];
        const on = theme === o;
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => choose(o)}
            className={cn(
              "flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-sm pointer-coarse:h-[44px]",
              on ? "border-line-strong bg-surface font-semibold text-ink shadow-sm" : "border-transparent font-medium text-muted hover:text-ink",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            {t.theme[o]}
          </button>
        );
      })}
    </div>
  );
}
