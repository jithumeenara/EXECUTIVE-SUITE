"use client";

import { useEffect, useState } from "react";
import { countdownText as label, type CountdownKind } from "@/lib/countdown-text";

/** "in 1 h 05 min" (or Malayalam), kept current every 15 s. The server's text is shown until the page is interactive. */
export function Countdown({ to, initial, locale = "en", kind = "in" }: { to: string; initial: string; locale?: "en" | "ml"; kind?: CountdownKind }) {
  const [text, setText] = useState(initial);
  useEffect(() => {
    const target = new Date(to).getTime();
    const tick = () => setText(label(target - Date.now(), locale, kind));
    const id = window.setInterval(tick, 15_000);
    const first = window.setTimeout(tick, 0);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(first);
    };
  }, [to, locale, kind]);
  return (
    <time dateTime={to} className="tabular-nums" suppressHydrationWarning>
      {text}
    </time>
  );
}
