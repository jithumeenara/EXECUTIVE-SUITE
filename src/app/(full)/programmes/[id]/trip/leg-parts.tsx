"use client";

import { startTransition, useActionState, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/ui/icons";
import { QuickForm } from "@/components/form";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import type { ActionState } from "@/lib/action-result";
import { LEG_MODES, type PersonRole } from "@/lib/trip-rules";
import { removeLeg, saveLeg } from "../../trip-actions";

export interface LegInput {
  id: string;
  mode: string;
  fromText: string;
  toText: string;
  /** "YYYY-MM-DDTHH:MM" in IST, for the inputs. */
  departs: string;
  arrives: string;
  carrier: string | null;
  ticket: string | null;
  pickupPersonId: string | null;
  pickupName: string | null;
  pickupPhone: string | null;
  note: string | null;
}

/** Adding a leg (no `leg`) or changing one, in one sheet; changing also offers to remove it. */
export function LegSheet({ programmeId, version, leg, people, day }: { programmeId: string; version: number; leg?: LegInput; people: { id: string; name: string; role: PersonRole }[]; day: string }) {
  const t = useT();
  const w = t.trip;
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const listFirst = !!leg?.pickupPersonId || (!leg?.pickupName && people.length > 0);
  const [fromList, setFromList] = useState(listFirst);
  // Each save starts a fresh form, so a second leg never carries the first one's numbers.
  const [round, setRound] = useState(0);
  // The sheet closes once the server has saved it.
  // A second tap before the answer is not sent (the server also refuses an old version).
  const busy = useRef(false);
  const [state, run, pending] = useActionState(async (prev: ActionState, form: FormData) => {
    try {
      const r = await saveLeg(prev, form);
      if (r.ok) {
        setOpen(false);
        setRound((n) => n + 1);
        setFromList(listFirst);
      }
      return r;
    } finally {
      busy.current = false;
    }
  }, null);
  const bad = (f: string) => (!!state && !state.ok && !!state.fields?.includes(f)) || undefined;
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending || busy.current) return;
    busy.current = true;
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };
  const id = (k: string) => `leg-${leg?.id ?? "new"}-${k}`;
  const title = leg ? w.legEdit : w.legAdd;

  return (
    <>
      {leg ? (
        <button type="button" className="icon-btn leg-edit press" aria-label={w.legEdit} title={w.legEdit} onClick={() => (setAsking(false), setOpen(true))}>
          <Icon name="edit" />
        </button>
      ) : (
        <button type="button" className="btn-big btn-sec leg-add" onClick={() => setOpen(true)}>
          + {w.legAdd}
        </button>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} label={title}>
        <h2 className="sheet-title">{title}</h2>
        {asking && leg ? (
          <div className="form leg-remove">
            <p>{fmt(w.legRemoveAsk, { from: leg.fromText, to: leg.toText })}</p>
            <QuickForm action={removeLeg} values={{ programmeId, version: String(version), legId: leg.id }} className="btn-big btn-pri leg-remove-yes">
              {w.legRemoveYes}
            </QuickForm>
            <button type="button" className="btn-big btn-sec" onClick={() => setAsking(false)}>
              {t.prog.keep}
            </button>
          </div>
        ) : (
          <form key={`${version}-${round}`} className="form trip-form" onSubmit={onSubmit} aria-busy={pending || undefined} noValidate>
            <input type="hidden" name="programmeId" value={programmeId} />
            <input type="hidden" name="version" value={version} />
            {leg ? <input type="hidden" name="legId" value={leg.id} /> : null}

            <fieldset className="kind-chips trip-chips">
              <legend>{w.legMode}</legend>
              {LEG_MODES.map((m) => (
                <label key={m} className="kind-chip">
                  <input type="radio" name="mode" value={m} defaultChecked={(leg?.mode ?? "flight") === m} />
                  {w.modes[m]}
                </label>
              ))}
            </fieldset>

            <div className="two">
              <div className="field">
                <label htmlFor={id("from")}>{w.legFrom}</label>
                <input id={id("from")} name="from" className="input" maxLength={120} defaultValue={leg?.fromText ?? ""} aria-invalid={bad("from")} />
              </div>
              <div className="field">
                <label htmlFor={id("to")}>{w.legTo}</label>
                <input id={id("to")} name="to" className="input" maxLength={120} defaultValue={leg?.toText ?? ""} aria-invalid={bad("to")} />
              </div>
            </div>
            <div className="field">
              <label htmlFor={id("departs")}>{w.departs}</label>
              <input id={id("departs")} name="departs" type="datetime-local" className="input" defaultValue={leg?.departs ?? `${day}T06:00`} aria-invalid={bad("departs")} />
            </div>
            <div className="field">
              <label htmlFor={id("arrives")}>{w.arrives}</label>
              <input id={id("arrives")} name="arrives" type="datetime-local" className="input" defaultValue={leg?.arrives ?? `${day}T08:00`} aria-invalid={bad("arrives")} />
            </div>
            <div className="field">
              <label htmlFor={id("carrier")}>{w.carrier}</label>
              <input id={id("carrier")} name="carrier" className="input" maxLength={80} defaultValue={leg?.carrier ?? ""} aria-describedby={id("carrier-hint")} />
              <small className="field-hint" id={id("carrier-hint")}>
                {w.carrierHint}
              </small>
            </div>
            <div className="field">
              <label htmlFor={id("ticket")}>{w.ticket}</label>
              <input id={id("ticket")} name="ticket" className="input" maxLength={60} autoComplete="off" defaultValue={leg?.ticket ?? ""} aria-describedby={id("ticket-hint")} />
              <small className="field-hint" id={id("ticket-hint")}>
                {w.ticketHint}
              </small>
            </div>

            <fieldset className="kind-chips trip-chips">
              <legend>{w.pickup}</legend>
              {people.length ? (
                <label className="kind-chip">
                  <input type="radio" name="pickupKind" checked={fromList} onChange={() => setFromList(true)} />
                  {w.pickupList}
                </label>
              ) : null}
              <label className="kind-chip">
                <input type="radio" name="pickupKind" checked={!fromList} onChange={() => setFromList(false)} />
                {w.pickupOther}
              </label>
            </fieldset>
            {fromList && people.length ? (
              <div className="field">
                <label htmlFor={id("pickupPerson")} className="sr-only">
                  {w.pickupList}
                </label>
                <select id={id("pickupPerson")} name="pickupPerson" className="input" defaultValue={leg?.pickupPersonId ?? ""}>
                  <option value="">{w.none}</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {w.roles[p.role]}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="two">
                <div className="field">
                  <label htmlFor={id("pickupName")}>{w.pickupName}</label>
                  <input id={id("pickupName")} name="pickupName" className="input" maxLength={120} defaultValue={leg?.pickupPersonId ? "" : (leg?.pickupName ?? "")} />
                </div>
                <div className="field">
                  <label htmlFor={id("pickupPhone")}>{w.pickupPhone}</label>
                  <input id={id("pickupPhone")} name="pickupPhone" type="tel" inputMode="tel" className="input" maxLength={40} defaultValue={leg?.pickupPersonId ? "" : (leg?.pickupPhone ?? "")} aria-invalid={bad("pickupPhone")} />
                </div>
              </div>
            )}
            <div className="field">
              <label htmlFor={id("note")}>{w.legNote}</label>
              <textarea id={id("note")} name="note" className="input" rows={2} maxLength={500} defaultValue={leg?.note ?? ""} />
            </div>

            {state && !state.ok ? (
              <p className="form-answer is-error" role="alert">
                {t.refusals[state.say]}
              </p>
            ) : null}
            <button type="submit" className="btn-big btn-pri" disabled={pending}>
              {pending ? w.saving : t.prog.saveEdit}
            </button>
            {leg ? (
              <button type="button" className="prog-delete press" onClick={() => setAsking(true)}>
                <Icon name="remove" /> {w.legRemove}
              </button>
            ) : null}
          </form>
        )}
      </Sheet>
    </>
  );
}
