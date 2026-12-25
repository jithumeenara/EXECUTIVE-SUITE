"use client";

import { useEffect } from "react";

/** A finger that starts this close to the edge is the phone's own "back". */
const EDGE = 28;
const FAR = 56;
/** Things that use a finger themselves; a field only while somebody writes in it. */
const OWN = "input:focus, textarea:focus, input[type=range], canvas, iframe, dialog, .cal-days, .cal-week, [data-no-swipe]";

const seen = (el: Element) => el.getClientRects().length > 0;
const scrollsSideways = (el: Element | null): boolean => {
  for (let e = el; e && e !== document.body; e = e.parentElement) if (e.scrollWidth > e.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
  return false;
};

/** The tab, menu or arrow this swipe leads to: 1 = the next one, -1 = the one before. */
function target(step: 1 | -1): HTMLElement | null {
  const bars = [...document.querySelectorAll<HTMLElement>("[data-swipe]")].filter(seen);
  // Tabs come before a row of filters.
  const bar = bars.find((b) => b.dataset.swipe === "tabs") ?? bars[0];
  if (bar) {
    const all = [...bar.querySelectorAll<HTMLElement>("a, button")];
    const i = all.findIndex((x) => x.matches("[aria-current], [aria-selected=true]"));
    return i < 0 ? null : (all[i + step] ?? null);
  }
  return [...document.querySelectorAll<HTMLElement>(step > 0 ? "[data-swipe-next]" : "[data-swipe-prev]")].find(seen) ?? null;
}

/**
 * On a phone a finger to the left opens the next tab and one to the right the tab before, as if it
 * was tapped: every bar marked data-swipe, and the arrows of a day or month (data-swipe-prev and -next).
 */
export function SwipeTabs() {
  useEffect(() => {
    let from: { x: number; y: number } | null = null;
    const start = (e: TouchEvent) => {
      from = null;
      const el = e.target instanceof Element ? e.target : null;
      const { clientX: x, clientY: y } = e.touches[0];
      if (e.touches.length > 1 || x < EDGE || x > window.innerWidth - EDGE || (window.visualViewport?.scale ?? 1) > 1.05) return;
      if (!el || el.closest(OWN) || document.querySelector("dialog[open]") || scrollsSideways(el)) return;
      from = { x, y };
    };
    const end = (e: TouchEvent) => {
      const a = from;
      from = null;
      if (!a || e.touches.length) return;
      const x = e.changedTouches[0].clientX - a.x;
      const y = e.changedTouches[0].clientY - a.y;
      if (Math.abs(x) < FAR || Math.abs(x) < 2 * Math.abs(y) || !window.getSelection()?.isCollapsed) return;
      target(x < 0 ? 1 : -1)?.click();
    };
    const drop = () => {
      from = null;
    };
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchend", end, { passive: true });
    document.addEventListener("touchcancel", drop, { passive: true });
    return () => {
      document.removeEventListener("touchstart", start);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", drop);
    };
  }, []);
  return null;
}
