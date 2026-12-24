import Link from "next/link";
import { StatusDot, type Status } from "./status";

export type Chip = { key: string; label: string; href: string; dot?: Status; count?: number };

/** Filter chips that scroll sideways; the chosen one is dark. Each is a link, so Back works. */
export function FilterChips({ label, chips, current }: { label: string; chips: Chip[]; current: string }) {
  return (
    <nav className="chips" aria-label={label}>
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
