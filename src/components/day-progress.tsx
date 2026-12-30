"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { progressAt, standingAt, type Going, type Span } from "@/lib/day-progress";

const EVERY_MS = 20_000;
/** Between two icons the mark stands beside them, never over one: in px from their middles. */
const WAY_ICON = 27;
const ITEM_ICON = 28;
/** Half of the mark with its white rim. */
const MARK = 12;

/**
 * The green mark on today's line (owner, 26 Dec 2026): the way behind is green with a light that
 * runs along it, and a mark with two rings going out stands at the programme that is on now, or on
 * the way between two. Once "left" is marked it goes from the way's own row to the programme, also
 * from home to the first one (27 Dec 2026), by the time the road takes: not a live place. By the clock of this device; it rests while the page is hidden. The words
 * ("On now") are on the card above, so this is a picture only.
 */
export function DayProgress() {
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const stood = useRef<string | null>(null);
  const [s, setS] = useState<{ rest: boolean; top: number; height: number; at: "on" | "between" | "way" | "after" } | null>(null);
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
      // The row of the way stands right before its programme.
      const ways = items.map((x) => {
        const row = x.previousElementSibling;
        return row instanceof HTMLElement && row.dataset.left ? row : null;
      });
      const going = ways.map((x): Going | null => {
        if (!x || x.dataset.arrived) return null;
        return [Number(x.dataset.left), x.dataset.there ? Number(x.dataset.there) : null, Number(x.dataset.taken ?? 0), x.dataset.pause ? Number(x.dataset.pause) : null];
      });
      const now = Date.now();
      const p = progressAt(spans, now, going);
      // One began or ended meanwhile: its words and colour come from the server.
      const resting = going.some((g) => g?.[3] && g[3] > now);
      const stands = `${standingAt(spans, now, going)}${resting ? " break" : ""}`;
      if (stood.current !== null && stood.current !== stands) router.refresh();
      stood.current = stands;
      if (p.at === "before") return setS(null);
      const centre = (x: HTMLElement) => x.offsetTop + x.offsetHeight / 2;
      const middle = (i: number) => centre(items[i]);
      // The day began when they left home.
      const top = ways[0] ? centre(ways[0]) : middle(0);
      const onWay = (i: number, part: number) => {
        const from = centre(ways[i]!) + WAY_ICON;
        return from + Math.max(0, middle(i) - ITEM_ICON - from) * part;
      };
      // Not left yet: between the programme that is over and the picture of the way to the next one.
      const wait = (i: number, part: number) => {
        const next = items[i + 1].previousElementSibling;
        const way = next instanceof HTMLElement && next.classList.contains("tl-way") ? next : null;
        const from = middle(i) + ITEM_ICON;
        return from + Math.max(0, (way ? centre(way) - WAY_ICON : middle(i + 1) - ITEM_ICON) - from) * part;
      };
      const y = p.at === "way" ? onWay(p.index, p.part) : p.at === "after" ? middle(items.length - 1) : p.at === "on" ? middle(p.index) : wait(p.index, p.part);
      // Nor over the picture of something else on the line: one that was called off, a flight, a private one.
      const free = (v: number) => {
        for (const icon of line.querySelectorAll<HTMLElement>(".tl-dot, .tl-way > i, .tl-leg > i")) {
          const at = icon.getBoundingClientRect();
          if (!at.height) continue;
          const c = at.top - line.getBoundingClientRect().top + at.height / 2;
          const off = at.height / 2 + MARK;
          if (Math.abs(v - c) < off) return v < c ? c - off : c + off;
        }
        return v;
      };
      const next = { rest: resting, top: Math.round(top), height: Math.max(0, Math.round((p.at === "on" || p.at === "after" ? y : free(y)) - top)), at: p.at };
      setS((old) => (old && old.top === next.top && old.height === next.height && old.at === next.at && old.rest === next.rest ? old : next));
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
    <div ref={ref} className="tl-now" aria-hidden="true" data-at={s?.at} data-rest={s?.rest || undefined}>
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
