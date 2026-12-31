"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { dmy, fmt } from "@/i18n/format";
import { weekday } from "@/lib/calendar";
import { dayPart } from "@/lib/home-view";
import { istDateKey, istHour, toInputDateTime } from "@/lib/time";

/** Specks of light: place across, size, seconds for one way up, and how far along they start. */
const DUST = [
  [6, 4, 19, 3], [15, 3, 24, 14], [24, 5, 21, 8], [33, 3, 17, 1], [42, 4, 26, 19], [51, 3, 20, 11],
  [60, 5, 23, 5], [68, 3, 18, 15], [76, 4, 25, 9], [84, 3, 21, 17], [91, 5, 19, 6], [97, 3, 24, 21],
] as const;

/**
 * The top of the dashboard: a greeting for the time of the day, a running clock and the date, on a
 * soft sky with a few slow specks of light. The time is India's, whatever the phone is set to.
 */
export function DashHero({ name, at, stage, children }: { /** The mascot, in place of the sun and the specks. */ stage?: ReactNode; name: string; /** The server's time: the same first picture on both sides. */ at: number; children?: ReactNode }) {
  const t = useT();
  const [now, setNow] = useState(at);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    // Just after each full second, so that no second is skipped; asleep while the tab is hidden.
    const tick = () => {
      const ms = Date.now();
      setNow(ms);
      timer = setTimeout(tick, 1000 - (ms % 1000) + 5);
    };
    const wake = () => {
      clearTimeout(timer);
      if (!document.hidden) tick();
    };
    wake();
    document.addEventListener("visibilitychange", wake);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);
  const date = new Date(now);
  const day = istDateKey(date);
  const hour = istHour(date);
  const part = dayPart(hour);
  const minutes = toInputDateTime(date).slice(14, 16);
  const seconds = String(Math.floor(now / 1000) % 60).padStart(2, "0");
  return (
    <section className="dash-hero" data-part={part} data-stage={stage ? "" : undefined}>
      {stage ? null : <span className="dash-dust" aria-hidden="true">
        {DUST.map(([x, size, secs, on]) => (
          <i key={x} style={{ "--x": `${x}%`, "--s": `${size}px`, "--d": `${secs}s`, "--on": `-${on}s` } as CSSProperties} />
        ))}
      </span>}
      <div className="dash-greet">
        <h2>{fmt(t.dash.to, { greet: t.dash.greet[part], name })}</h2>
        {stage ? null : (
          <span className="dash-sky" aria-hidden="true">
            <Icon name={part === "night" ? "moon" : "sun"} />
          </span>
        )}
      </div>
      <p className="dash-clock">
        <time dateTime={toInputDateTime(date).slice(11)}>
          {hour % 12 || 12}:{minutes}
          <small aria-hidden="true">{seconds}</small>
          <b>{hour < 12 ? "AM" : "PM"}</b>
        </time>
        <span>
          {t.days[weekday(day)]}, {dmy(day)}
        </span>
      </p>
      {stage}
      {children}
    </section>
  );
}
