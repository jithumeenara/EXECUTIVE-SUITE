"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import { Icon } from "./icons";

interface Entry {
  key: string;
  url: string | null;
  index: number;
}
/** What this browser tab went through, where the browser tells it. */
const past = () => (window as unknown as { navigation?: { entries(): Entry[]; currentEntry: Entry | null; traverseTo(key: string): { committed: Promise<unknown>; finished: Promise<unknown> } } }).navigation;

/** Where the page `href` was open last; null: it was not, or the browser does not say. */
function before(href: string): Entry | null {
  const nav = past();
  const here = nav?.currentEntry?.index ?? -1;
  if (!nav || here < 1) return null;
  const to = new URL(href, location.href).href;
  return nav.entries().findLast((e) => e.index < here && e.url === to) ?? null;
}

/**
 * The arrow (or the cross) at the top left. It really goes back to the page it names, when that one was
 * open before, and else takes this page's place: so the phone's own back button never walks through the same
 * pages again and again (owner, 1 Jan 2027).
 */
export function BackLink({ href, label, close = false }: { href: string; label: string; close?: boolean }) {
  const router = useRouter();
  const go = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const to = before(href);
    if (!to) return;
    e.preventDefault();
    // The page comes back as it was left: what changed meanwhile is read anew.
    window.addEventListener("popstate", () => setTimeout(() => router.refresh()), { once: true });
    // To that very page, and not "so many steps": a second tap leads nowhere else.
    const r = past()!.traverseTo(to.key);
    for (const p of [r.committed, r.finished]) p.catch(() => undefined);
  };
  return (
    <Link href={href} replace className="head-btn head-back press" aria-label={label} onClick={go}>
      <Icon name={close ? "close" : "back"} />
    </Link>
  );
}
