"use client";

import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";

// "Where now" (REBUILD.md section 9): Kerala = Kathakali face, Parliament = the building, another
// state = a pin with its name, not known = a faded pin. A tap opens a sheet with the place, when it
// was known and the next programme. The two drawings are the prototype's (calendar.html).
// Shown only after sign-in; for an MLA nothing about Delhi appears.

export type WhereKind = "kerala" | "parliament" | "delhi" | "state" | "unknown";
export interface Where {
  kind: WhereKind;
  /** Place and state as known (e.g. "Kollam"), or the state's name for kind "state". */
  place: string;
  /** When it was known, already in words ("5 minutes ago"). */
  when: string;
  next?: string;
}

const DOTS = Array.from({ length: 9 }, (_, i) => {
  const a = Math.PI * (1 + i / 8);
  return [50 + 27.5 * Math.cos(a), 34 + 27.5 * Math.sin(a)] as const;
});

export function Kathakali({ className }: { className?: string }) {
  return (
    <svg className={`pic kathakali ${className ?? ""}`} viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="34" r="31" fill="#d99a1c" />
      <circle cx="50" cy="34" r="24" fill="#b3172b" />
      <circle cx="50" cy="34" r="17" fill="#e9b93a" />
      {DOTS.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="2.6" fill="#fff6d8" />
      ))}
      <path d="M24 52q-6 34 26 44q32-10 26-44z" fill="#fff" />
      <path d="M29 50q-3 30 21 39q24-9 21-39q-21-12-42 0z" fill="#27a052" />
      <path d="M29 50q21-13 42 0l-2 6q-19-10-38 0z" fill="#e9b93a" />
      <path d="M32 61q8-7 15 0M53 61q7-7 15 0" fill="none" stroke="#111" strokeWidth="3" strokeLinecap="round" />
      <path d="M32 66q7-6 14 0q-7 5-14 0zM54 66q7-6 14 0q-7 5-14 0z" fill="#fff" stroke="#111" strokeWidth="1.6" />
      <g className="wn-eyes">
        <circle cx="39" cy="66" r="2.6" />
        <circle cx="61" cy="66" r="2.6" />
      </g>
      <path d="M50 50l3 5-3 5-3-5z" fill="#c8102e" />
      <path d="M42 80q8-5 16 0q-8 7-16 0z" fill="#c8102e" />
      <circle cx="20" cy="56" r="6" fill="#e9b93a" />
      <circle cx="80" cy="56" r="6" fill="#e9b93a" />
    </svg>
  );
}

export function Parliament({ className }: { className?: string }) {
  return (
    <svg className={`pic parliament ${className ?? ""}`} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" aria-hidden="true">
      <path pathLength={1} d="M50 12v12" />
      <path className="wn-flag" pathLength={1} d="M50 13h13v7H50" fill="var(--ask)" />
      <path pathLength={1} d="M34 38a16 14 0 0132 0" />
      <path pathLength={1} d="M14 46a36 9 0 0172 0v6H14z" />
      {[20, 30, 40, 50, 60, 70, 80].map((x) => (
        <line key={x} pathLength={1} x1={x} y1="53" x2={x} y2="74" />
      ))}
      <path pathLength={1} d="M12 76h76M8 84h84" />
    </svg>
  );
}

function Pin({ faded }: { faded?: boolean }) {
  return (
    <svg className={`pic pin${faded ? " faded" : ""}`} viewBox="0 0 100 100" aria-hidden="true">
      <path d="M50 92s-30-30-30-52a30 30 0 0160 0c0 22-30 52-30 52z" fill="var(--red)" />
      <circle cx="50" cy="40" r="11" fill="var(--bg)" />
    </svg>
  );
}

function Picture({ kind, className }: { kind: WhereKind; className?: string }) {
  if (kind === "kerala") return <Kathakali className={className} />;
  if (kind === "parliament") return <Parliament className={className} />;
  return <Pin faded={kind === "unknown"} />;
}

export function WhereNow({ where }: { where: Where }) {
  const t = useT();
  const w = t.where;
  const [open, setOpen] = useState(false);
  const title = where.kind === "kerala" ? w.kerala : where.kind === "parliament" ? w.parliament : where.kind === "delhi" ? w.delhi : where.kind === "state" ? fmt(w.state, { state: where.place }) : w.unknown;
  const line = where.kind === "unknown" ? fmt(w.lastKnown, { place: where.place, when: where.when }) : fmt(w.known, { place: where.place, when: where.when });
  return (
    <>
      <button type="button" className={`where-now press wn-${where.kind}`} aria-label={fmt(w.open, { where: title })} onClick={() => setOpen(true)}>
        <Picture kind={where.kind} />
        {where.kind !== "unknown" ? <span className="wn-live" aria-hidden="true" /> : null}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={title}>
        {open ? (
          <div className="wn-sheet">
            <Picture kind={where.kind} className="wn-big" />
            <h2>{title}</h2>
            <p>
              {line}
              {where.next ? (
                <>
                  <br />
                  {fmt(w.next, { title: where.next })}
                </>
              ) : null}
            </p>
            <button type="button" className="btn-big btn-pri" onClick={() => setOpen(false)}>
              {t.common.ok}
            </button>
          </div>
        ) : null}
      </Sheet>
    </>
  );
}
