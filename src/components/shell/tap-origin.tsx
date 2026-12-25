"use client";

import { useEffect } from "react";

/** Remembers how far down the screen a programme was tapped, so its page grows from there (ui.css, grow-in). */
export function TapOrigin() {
  useEffect(() => {
    const note = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest('a[href^="/programmes/"]') : null;
      if (!link) return;
      const r = link.getBoundingClientRect();
      document.documentElement.style.setProperty("--tap-y", `${Math.round(r.top + r.height / 2)}px`);
    };
    document.addEventListener("click", note, true);
    return () => document.removeEventListener("click", note, true);
  }, []);
  return null;
}
