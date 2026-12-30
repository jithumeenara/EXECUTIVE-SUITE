"use client";

import { startTransition, useState } from "react";
import { planBreak, sayBreak } from "@/app/(full)/programmes/car-actions";
import { ActionForm, Field, QuickForm, TextInput } from "@/components/form";
import { HereNow } from "@/components/here-now";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { clockWords, fmt, minutesText } from "@/i18n/format";
import type { ActionState } from "@/lib/action-result";
import { formatTime } from "@/lib/time";
import { BREAK_KINDS, BREAK_LENGTHS, BREAK_MAX, BREAK_NOW, BREAK_WORDS_MAX, thereWith } from "@/lib/trip-break";

export interface BreakToolProps {
  programmeId: string;
  /** The version of its trip. */
  version: number;
  title: string;
  plan: { minutes: number; kind: string; place: string | null; onWay: boolean } | null;
  /** "Left" is marked: what is said now is a break they take. In ms; `road` in minutes, null when not known. */
  left: { at: number; road: number | null; taken: number; due: number } | null;
  /** One is going on: what, and until when, in words. */
  until: string | null;
}

/** The small cup on the way between two programmes (UPDATE9, B). Asked in this order (owner, 27 Dec 2026): what for, where, how long. */
export function BreakTool(p: BreakToolProps) {
  const t = useT();
  const w = t.pause;
  const [open, setOpen] = useState(false);
  // As it was when the sheet opened: a change by somebody else meanwhile is refused, not overwritten.
  const [version, setVersion] = useState(p.version);
  const [length, setLength] = useState(String(p.plan?.minutes ?? 30));
  const [kind, setKind] = useState(p.plan?.kind ?? "meal");
  const [when, setWhen] = useState(p.plan && !p.plan.onWay ? "before" : "way");
  const [forWhat, setForWhat] = useState("tea");
  // When the sheet was opened: what each length would mean is worked out from there.
  const [now, setNow] = useState(0);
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
    setNow(Date.now());
    setForWhat(p.plan?.kind ?? "tea");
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
  /** "There at about 6:33 PM · 3 min late". */
  const meant = (minutes: number) => {
    const r = p.left ? thereWith({ left: new Date(p.left.at), road: p.left.road, taken: p.left.taken, due: new Date(p.left.due) }, minutes, new Date(now)) : null;
    return r ? { late: r.late > 0, text: `${fmt(w.there, { time: clockWords(formatTime(r.at)) })} · ${r.late ? fmt(w.lateBy, { time: min(r.late) }) : w.inTime}` } : null;
  };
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
              <p className="note">{p.until}</p>
              <QuickForm action={closing(sayBreak)} values={{ ...id, go: "1" }} className="btn-big btn-pri">
                {w.goOn}
              </QuickForm>
              <HereNow programmeId={p.programmeId} />
              <QuickForm action={closing(sayBreak)} values={{ ...id, back: "1" }} className="prog-delete press">
                {w.back}
              </QuickForm>
            </>
          ) : (
            <>
              <p className="note">{w.nowNote}</p>
              <ActionForm action={closing(sayBreak)} submit={w.startNow} working={t.trip.saving} keep className="trip-form">
                <input type="hidden" name="programmeId" value={p.programmeId} />
                {chips(w.what, "kind", forWhat, BREAK_NOW.map((k) => [k, w.kinds[k]]), setForWhat)}
                {forWhat === "other" ? (
                  <Field label={w.words} htmlFor="words">
                    <TextInput name="words" maxLength={BREAK_WORDS_MAX} autoComplete="off" />
                  </Field>
                ) : null}
                <HereNow programmeId={p.programmeId} />
                <fieldset className="cup-now">
                  <legend>{w.long}</legend>
                  {[...BREAK_LENGTHS.map((n) => String(n)), ""].map((n) => {
                    const m = n ? meant(Number(n)) : null;
                    return (
                      <label key={n || "own"} className="cup-length">
                        <input type="radio" name="minutes" value={n} checked={n ? length === n : own} onChange={() => setLength(n)} />
                        <b>{n ? min(Number(n)) : w.own}</b>
                        {m ? <small className={m.late ? "is-late" : undefined}>{m.text}</small> : null}
                      </label>
                    );
                  })}
                </fieldset>
                {own ? ownField : null}
              </ActionForm>
            </>
          )
        ) : (
          <>
            <ActionForm action={closing(planBreak)} submit={t.car.save} working={t.trip.saving} keep className="trip-form">
              <input type="hidden" name="programmeId" value={p.programmeId} />
              <input type="hidden" name="version" value={version} />
              {chips(w.what, "kind", kind, BREAK_KINDS.map((k) => [k, w.kinds[k]]), setKind)}
              <Field label={w.place} htmlFor="place">
                <TextInput name="place" defaultValue={p.plan?.place ?? ""} maxLength={120} autoComplete="off" />
              </Field>
              {chips(w.long, "minutes", own ? "" : length, [...BREAK_LENGTHS.map((n): [string, string] => [String(n), min(n)]), ["", w.own]], setLength)}
              {own ? ownField : null}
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
