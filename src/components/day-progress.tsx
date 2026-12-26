"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { progressAt, type Span } from "@/lib/day-progress";

const EVERY_MS = 20_000;

/**
 * The green mark on today's line (owner, 26 Dec 2026): the way behind is green with a light that
 * runs along it, and a mark with two rings going out stands at the programme that is on now, or on
 * the way between two. By the clock of this device; it rests while the page is hidden. The words
 * ("On now") are on the card above, so this is a picture only.
 */
export function DayProgress() {
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const stood = useRef<string | null>(null);
  const [s, setS] = useState<{ top: number; height: number; at: "on" | "between" | "after" } | null>(null);
  useEffect(() => {
    const line = ref.current?.parentElement;
    if (!line) return;
    const look = () => {
      if (document.hidden) return;
      const items = [...line.querySelectorAll<HTMLElement>("[data-span]")];
      const spans = items.map((x): Span => {
        const [from, to] = x.dataset.span!.split("-").map(Number);
        return [from, to];
      });
      const p = progressAt(spans, Date.now());
      // One began or ended meanwhile: its words and colour come from the server.
      const stands = "index" in p ? `${p.at}${p.index}` : p.at;
      if (stood.current !== null && stood.current !== stands) router.refresh();
      stood.current = stands;
      if (p.at === "before") return setS(null);
      const middle = (i: number) => items[i].offsetTop + items[i].offsetHeight / 2;
      const top = middle(0);
      const y = p.at === "after" ? middle(items.length - 1) : p.at === "on" ? middle(p.index) : middle(p.index) + (middle(p.index + 1) - middle(p.index)) * p.part;
      const next = { top: Math.round(top), height: Math.max(0, Math.round(y - top)), at: p.at };
      setS((old) => (old && old.top === next.top && old.height === next.height && old.at === next.at ? old : next));
    };
    const size = new ResizeObserver(look);
    size.observe(line);
    const timer = setInterval(look, EVERY_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      size.disconnect();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [router]);
  return (
    <div ref={ref} className="tl-now" aria-hidden="true" data-at={s?.at}>
      {s ? (
        <>
          <span className="tl-done" style={{ top: s.top, height: s.height }}>
            {s.at === "after" ? null : <i />}
          </span>
          {s.at === "after" ? null : (
            <span className="tl-here" style={{ transform: `translateY(${s.top + s.height}px)` }}>
              <i />
            </span>
          )}
        </>
      ) : null}
    </div>
  );
}
