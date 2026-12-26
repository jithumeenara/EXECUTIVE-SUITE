"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { sayWhere } from "@/app/(tabs)/where-actions";
import { Answer } from "@/components/form";
import { IconTile } from "@/components/ui/icons";
import { Popup } from "@/components/ui/popup";
import { StateIcon } from "@/components/state-icon";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import type { Spot } from "@/lib/day-states";
import type { StateCode } from "@/lib/state-names";

// "Where now" (REBUILD.md section 9): Kerala = Kathakali face, Parliament = the building, another
// state = its own picture (state-icon.tsx) with its name, not known = a faded pin. A tap opens a sheet with the place, when it
// was known and the next programme. The two drawings are the prototype's (calendar.html).
// Shown only after sign-in; for an MLA nothing about Delhi appears.

/** "outside": another state than Kerala whose name is not said (a member of the assembly in Delhi). */
export type WhereKind = "kerala" | "parliament" | "delhi" | "state" | "outside" | "unknown";
export interface Where {
  kind: WhereKind;
  /** The state's name, only for kind "state". */
  state?: string;
  /** Its code, for its picture. */
  code?: StateCode;
  /** The place as written; empty when a person only said the state, or nothing is known. */
  place: string;
  /** When it was known, already in words; empty when nothing is known. */
  when: string;
  next?: string;
  /** Unfinished works close to that place. */
  near: { id: string; name: string; km: number }[];
  /** Whether Delhi and Parliament may be chosen (never for a member of the assembly). */
  delhi: boolean;
  states: { code: string; name: string }[];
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

/** The legislative assembly: the sloping Kerala roofs over a row of pillars. */
export function Assembly({ className }: { className?: string }) {
  return (
    <svg className={`pic assembly ${className ?? ""}`} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path pathLength={1} d="M50 8v12" />
      <path className="wn-flag" pathLength={1} d="M50 9h13v7H50" fill="var(--ask)" />
      <path pathLength={1} d="M32 36l18-16 18 16z" />
      <path pathLength={1} d="M12 54l16-14h44l16 14z" />
      {[22, 36, 50, 64, 78].map((x) => (
        <line key={x} pathLength={1} x1={x} y1="56" x2={x} y2="75" />
      ))}
      <path pathLength={1} d="M14 77h72M8 85h84" />
    </svg>
  );
}

function Pin({ faded, className }: { faded?: boolean; className?: string }) {
  return (
    <svg className={`pic pin${faded ? " faded" : ""} ${className ?? ""}`} viewBox="0 0 100 100" aria-hidden="true">
      <path d="M50 92s-30-30-30-52a30 30 0 0160 0c0 22-30 52-30 52z" fill="var(--red)" />
      <circle cx="50" cy="40" r="11" fill="var(--bg)" />
    </svg>
  );
}

/** The picture of a state, of the Parliament ("PARL") or the assembly ("ASM"). The name is always said beside it. */
export function SpotIcon({ spot, className }: { spot: Spot; className?: string }) {
  if (spot === "KL") return <Kathakali className={className} />;
  if (spot === "PARL") return <Parliament className={className} />;
  if (spot === "ASM") return <Assembly className={className} />;
  return <StateIcon code={spot} className={className} />;
}

function Picture({ kind, code, className }: { kind: WhereKind; code?: StateCode; className?: string }) {
  const spot: Spot | undefined = kind === "kerala" ? "KL" : kind === "parliament" ? "PARL" : kind === "delhi" ? "DL" : kind === "state" ? code : undefined;
  if (spot) return <SpotIcon spot={spot} className={className} />;
  return <Pin faded={kind === "unknown"} className={className} />;
}

export function WhereNow({ where }: { where: Where }) {
  const t = useT();
  const w = t.where;
  const [open, setOpen] = useState(false);
  const title = where.kind === "state" ? fmt(w.state, { state: where.state ?? "" }) : w[where.kind];
  const known = where.kind !== "unknown";
  const line = !where.when ? (known ? "" : w.nothing) : fmt(known ? (where.place ? w.known : w.said) : where.place ? w.lastKnown : w.lastSaid, { place: where.place, when: where.when });
  const say = [["KL", w.inKerala], ...(where.delhi ? [["parliament", w.inParliament], ["DL", w.inDelhi]] : [])];
  return (
    <>
      <button type="button" className={`where-now press wn-${where.kind}`} aria-label={fmt(w.open, { where: title })} onClick={() => setOpen(true)}>
        <Picture kind={where.kind} code={where.code} />
        {known ? <span className="wn-live" aria-hidden="true" /> : null}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={title}>
        {open ? (
          <div className="wn-sheet">
            <Picture kind={where.kind} code={where.code} className="wn-big" />
            <h2>{title}</h2>
            <p>
              {line}
              {where.next ? (
                <>
                  {line ? <br /> : null}
                  {fmt(w.next, { title: where.next })}
                </>
              ) : null}
            </p>
            {where.near.length ? (
              <>
                <h3>{w.near}</h3>
                <div className="list-box small-rows">
                  {where.near.map((n) => (
                    <Link key={n.id} href={`/fund/work/${n.id}`} className="list-row" onClick={() => setOpen(false)}>
                      <span>{n.name}</span>
                      <small>{fmt(w.km, { n: n.km })}</small>
                    </Link>
                  ))}
                </div>
              </>
            ) : null}
            <SayWhere say={say} states={where.states} onLeave={() => setOpen(false)} />
          </div>
        ) : null}
      </Sheet>
    </>
  );
}

/**
 * "Not right? Tap to correct." Kerala can always be said; another state, Delhi or Parliament only
 * when today's schedule has it. When it has not, a message says so and leads to the schedule.
 */
function SayWhere({ say, states, onLeave }: { say: string[][]; states: Where["states"]; onLeave: () => void }) {
  const t = useT();
  const w = t.where;
  const [state, run, pending] = useActionState(sayWhere, null);
  const [asked, setAsked] = useState("");
  const [seen, setSeen] = useState<typeof state>(null);
  const missing = state && !state.ok && state.say === "whereNotPlanned" ? state : null;
  return (
    <>
      <h3>{w.wrong}</h3>
      <form action={run} className="wn-say" aria-busy={pending || undefined}>
        {say.map(([value, label]) => (
          <button key={value} type="submit" name="state" value={value} className="wn-pick press" disabled={pending} onClick={() => setAsked(value)}>
            {label}
          </button>
        ))}
      </form>
      <form action={run} className="form wn-other" onSubmit={() => setAsked("")}>
        <label htmlFor="wn-state" className="sr-only">
          {w.other}
        </label>
        <select id="wn-state" name="state" defaultValue="" required>
          <option value="" disabled>
            {w.other}
          </option>
          {states.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
        <button type="submit" className="wn-pick press" disabled={pending} aria-busy={pending || undefined}>
          {w.set}
        </button>
        {state && !state.ok && !missing ? <Answer state={state} /> : null}
      </form>
      <Popup open={!!missing && seen !== state} onClose={() => setSeen(state)} label={w.notPlannedTitle}>
        <IconTile name="warn" tone="red" />
        <h2 className="popup-ask">{w.notPlannedTitle}</h2>
        <p className="note">{t.refusals.whereNotPlanned}</p>
        <div className="popup-btns">
          <button type="button" className="btn-big btn-pri" onClick={() => setSeen(state)}>
            {t.common.ok}
          </button>
          <Link className="btn-big btn-sec" href={asked === "parliament" ? "/programmes/new?kind=parliament" : "/programmes/new"} onClick={onLeave}>
            {w.addToSchedule}
          </Link>
        </div>
      </Popup>
    </>
  );
}
