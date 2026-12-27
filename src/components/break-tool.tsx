"use client";

import { startTransition, useState } from "react";
import { planBreak, sayBreak } from "@/app/(full)/programmes/car-actions";
import { ActionForm, Field, QuickForm, TextInput } from "@/components/form";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { fmt, minutesText } from "@/i18n/format";
import type { ActionState } from "@/lib/action-result";
import { BREAK_KINDS, BREAK_LENGTHS, BREAK_MAX } from "@/lib/trip-break";

export interface BreakToolProps {
  programmeId: string;
  /** The version of its trip. */
  version: number;
  title: string;
  plan: { minutes: number; kind: string; place: string | null; onWay: boolean } | null;
  /** "Left" is marked: what is said now is a break they take. */
  left: boolean;
  /** One is going on until then, in words. */
  until: string | null;
}

/** The small cup on the way between two programmes (UPDATE9, B). */
export function BreakTool(p: BreakToolProps) {
  const t = useT();
  const w = t.pause;
  const [open, setOpen] = useState(false);
  // As it was when the sheet opened: a change by somebody else meanwhile is refused, not overwritten.
  const [version, setVersion] = useState(p.version);
  const [length, setLength] = useState(String(p.plan?.minutes ?? 30));
  const [kind, setKind] = useState(p.plan?.kind ?? "meal");
  const [when, setWhen] = useState(p.plan && !p.plan.onWay ? "before" : "way");
  const own = !BREAK_LENGTHS.some((n) => String(n) === length);
  const label = fmt(p.plan || p.until ? w.change : w.add, { title: p.title });
  const min = (n: number) => minutesText(n, t.trip) ?? "";
  const closing = (action: typeof planBreak) => async (prev: ActionState, form: FormData) => {
    const r = await action(prev, form);
    // Together with the page's new data: opened again at once it shows what was saved.
    if (r.ok) startTransition(() => setOpen(false));
    return r;
  };
  const id = { programmeId: p.programmeId };
  const show = () => {
    setVersion(p.version);
    setLength(String(p.plan?.minutes ?? 30));
    setKind(p.plan?.kind ?? "meal");
    setWhen(p.plan && !p.plan.onWay ? "before" : "way");
    setOpen(true);
  };
  const chips = (legend: string, name: string, value: string, options: [string, string][], pick: (v: string) => void) => (
    <fieldset className="kind-chips trip-chips">
      <legend>{legend}</legend>
      {options.map(([k, text]) => (
        <label key={k} className="kind-chip">
          <input type="radio" name={name} value={k} checked={value === k} onChange={() => pick(k)} />
          {text}
        </label>
      ))}
    </fieldset>
  );
  const ownField = (
    <Field label={w.own} htmlFor="own">
      <TextInput name="own" inputMode="numeric" pattern="[0-9]*" maxLength={3} defaultValue={own ? length : ""} placeholder={`5 – ${BREAK_MAX}`} autoComplete="off" />
    </Field>
  );
  return (
    <>
      <button type="button" className={`cup-btn press${p.plan || p.until ? " is-on" : ""}`} aria-label={label} title={label} aria-haspopup="dialog" onClick={show}>
        <span aria-hidden="true">
          <Icon name="cup" />
        </span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={p.left ? w.nowTitle : w.title}>
        <h2 className="sheet-title">{p.left ? w.nowTitle : w.title}</h2>
        {!open ? null : p.left ? (
          p.until ? (
            <>
              <p className="note">{fmt(w.until, { time: p.until })}</p>
              <QuickForm action={closing(sayBreak)} values={{ ...id, back: "1" }} className="btn-big btn-sec">
                {w.back}
              </QuickForm>
            </>
          ) : (
            <>
              <p className="note">{w.nowNote}</p>
              <div className="cup-now">
                {BREAK_LENGTHS.map((n) => (
                  <QuickForm key={n} action={closing(sayBreak)} values={{ ...id, minutes: String(n) }} className="btn-big btn-sec">
                    {min(n)}
                  </QuickForm>
                ))}
              </div>
              <ActionForm action={closing(sayBreak)} submit={t.trip.ok} working={t.trip.saving} keep>
                <input type="hidden" name="programmeId" value={p.programmeId} />
                {ownField}
              </ActionForm>
            </>
          )
        ) : (
          <>
            <ActionForm action={closing(planBreak)} submit={t.car.save} working={t.trip.saving} keep className="trip-form">
              <input type="hidden" name="programmeId" value={p.programmeId} />
              <input type="hidden" name="version" value={version} />
              {chips(w.what, "kind", kind, BREAK_KINDS.map((k) => [k, w.kinds[k]]), setKind)}
              {chips(w.long, "minutes", own ? "" : length, [...BREAK_LENGTHS.map((n): [string, string] => [String(n), min(n)]), ["", w.own]], setLength)}
              {own ? ownField : null}
              <Field label={w.place} htmlFor="place">
                <TextInput name="place" defaultValue={p.plan?.place ?? ""} maxLength={120} autoComplete="off" />
              </Field>
              {chips(w.when, "when", when, [["way", w.onWay], ["before", w.before]], setWhen)}
              <p className="note">{w.leaveNote}</p>
            </ActionForm>
            {p.plan ? (
              <QuickForm action={closing(planBreak)} values={{ ...id, version: String(version), off: "1" }} className="prog-delete press">
                {w.off}
              </QuickForm>
            ) : null}
          </>
        )}
      </Sheet>
    </>
  );
}
