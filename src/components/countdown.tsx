"use client";

import { useEffect, useState } from "react";

function label(ms: number) {
  if (ms <= 0) return "now";
  const total = Math.ceil(ms / 60_000);
  if (total < 60) return `in ${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `in ${h} h ${String(m).padStart(2, "0")} min` : `in ${h} h`;
}

/** "in 1 h 05 min", kept current every 15 s. The server's text is shown until the page is interactive. */
export function Countdown({ to, initial }: { to: string; initial: string }) {
  const [text, setText] = useState(initial);
  useEffect(() => {
    const target = new Date(to).getTime();
    const tick = () => setText(label(target - Date.now()));
    const id = window.setInterval(tick, 15_000);
    const first = window.setTimeout(tick, 0);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(first);
    };
  }, [to]);
  return (
    <time dateTime={to} suppressHydrationWarning>
      {text}
    </time>
  );
}
