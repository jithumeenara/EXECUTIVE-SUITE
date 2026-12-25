"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { StatusDot, type Status } from "./status";

export type Chip = { key: string; label: string; href: string; dot?: Status; count?: number };

/** Filter chips that scroll sideways; the chosen one is dark and is brought into view (as in the
 *  prototype). Each is a link, so Back works. */
export function FilterChips({ label, chips, current }: { label: string; chips: Chip[]; current: string }) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = nav.current;
    const on = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !on) return;
    row.scrollLeft = Math.max(0, on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2);
  }, [current]);
  return (
    <nav className="chips" data-swipe="chips" aria-label={label} ref={nav}>
      {chips.map((c) => (
        <Link key={c.key} href={c.href} replace scroll={false} aria-current={c.key === current ? "true" : undefined}>
          {c.dot ? <StatusDot status={c.dot} /> : null}
          {c.label}
          {c.count ? ` ${c.count}` : null}
        </Link>
      ))}
    </nav>
  );
}
