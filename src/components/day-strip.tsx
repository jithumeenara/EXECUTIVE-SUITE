"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useTransition, type ReactNode, type TouchEvent } from "react";

/** A finger that starts this close to the edge is the phone's own "back". */
const EDGE = 28;
const SWIPE = 56;

/**
 * The dates of the week view in one row that scrolls sideways, date by date: seven are seen, the
 * rest wait on both sides. Where it comes to rest is the first of the seven days listed below. A
 * swipe over the list moves by one day.
 */
export function DayStrip({ days, start, label, cells, children }: { days: string[]; start: string; label: string; cells: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const strip = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef(false);
  const from = useRef<{ x: number; y: number } | null>(null);
  const [pending, go] = useTransition();
  const at = days.indexOf(start);

  // Before the page is painted, so the row never jumps; again when the phone is turned.
  useLayoutEffect(() => {
    const el = strip.current;
    if (!el) return;
    const place = () => {
      el.scrollLeft = (el.scrollWidth / days.length) * at;
    };
    place();
    // It also calls once at the start, sometimes late: that must not stop a finger already moving the row.
    let width = el.clientWidth;
    const turned = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      place();
    });
    turned.observe(el);
    return () => turned.disconnect();
  }, [at, days.length, start]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const show = (i: number) => {
    const day = days[Math.max(0, Math.min(days.length - 7, i))];
    if (day && day !== start) go(() => router.replace(`/calendar?v=w&w=${day}`, { scroll: false }));
  };
  const rest = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = strip.current;
      if (el && !held.current) show(Math.round(el.scrollLeft / (el.scrollWidth / days.length)));
    }, 140);
  };
  const hold = () => {
    held.current = true;
  };
  const release = () => {
    held.current = false;
    rest();
  };
  const swiped = (e: TouchEvent) => {
    const a = from.current;
    from.current = null;
    if (!a) return;
    const x = e.changedTouches[0].clientX - a.x;
    if (Math.abs(x) > SWIPE && Math.abs(x) > 2 * Math.abs(e.changedTouches[0].clientY - a.y)) show(at + (x < 0 ? 1 : -1));
  };
  return (
    <>
      <div className="cal-strip">
        <div ref={strip} className="cal-days" role="group" aria-label={label} onScroll={rest} onClick={() => clearTimeout(timer.current)} onTouchStart={hold} onTouchEnd={release} onTouchCancel={release}>
          {cells}
        </div>
      </div>
      <div
        className="cal-week"
        aria-busy={pending || undefined}
        onTouchStart={(e) => {
          const { clientX: x, clientY: y } = e.touches[0];
          from.current = e.touches.length === 1 && x > EDGE && x < window.innerWidth - EDGE ? { x, y } : null;
        }}
        onTouchEnd={swiped}
        onTouchCancel={() => {
          from.current = null;
        }}
      >
        {children}
      </div>
    </>
  );
}
