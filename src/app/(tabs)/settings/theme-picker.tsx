"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { parseTheme, THEME_EVENT, THEME_KEY, THEMES, type Theme } from "@/lib/theme";

const ICON = { system: "device", light: "sun", dark: "moon" } as const;

const listen = (tell: () => void) => {
  window.addEventListener("storage", tell);
  window.addEventListener(THEME_EVENT, tell);
  return () => {
    window.removeEventListener("storage", tell);
    window.removeEventListener(THEME_EVENT, tell);
  };
};
const read = (): Theme => {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
};

/** System, light or dark: for this browser only. The script in <head> does the change. */
export function ThemePicker() {
  const w = useT().settings;
  // Not known on the server: nothing is marked until the browser has said it.
  const now = useSyncExternalStore<Theme | null>(listen, read, () => null);
  const choose = (theme: Theme) => {
    try {
      if (theme === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, theme);
    } catch {
      return;
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  };
  return (
    <div className="theme-pick" role="group" aria-label={w.theme}>
      {THEMES.map((k) => (
        <button key={k} type="button" className="press" aria-pressed={now === k} onClick={() => choose(k)}>
          <Icon name={ICON[k]} />
          {w.themes[k]}
        </button>
      ))}
    </div>
  );
}
