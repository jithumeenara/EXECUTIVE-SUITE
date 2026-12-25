"use client";

import { useState } from "react";
import { ActionForm, Field, TextInput } from "@/components/form";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { deleteWork, submitDays, submitMove } from "./actions";

type Option = { id: string; name: string };

/** ഫയൽ നീങ്ങി: one fixed button that opens the sheet (stage, officer, date, spent so far, note). */
export function FileMovedSheet({
  workId,
  was,
  stages,
  officers,
  stageId,
  officerId,
  today,
  minDay,
  spent,
}: {
  workId: string;
  was: string;
  stages: Option[];
  officers: Option[];
  stageId: string;
  officerId: string;
  today: string;
  minDay: string;
  spent: string;
}) {
  const w = useT().work;
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="work-foot">
        <button type="button" className="btn-big btn-pri" onClick={() => setOpen(true)}>
          {w.fileMoved}
        </button>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.fileMoved}>
        <h2 className="sheet-title">{w.fileMoved}</h2>
        <ActionForm
          action={submitMove}
          submit={w.save}
          working={w.saving}
          keep
          secondary={
            <button type="button" className="btn-big btn-sec" onClick={() => setOpen(false)}>
              {w.cancel}
            </button>
          }
        >
          <input type="hidden" name="workId" value={workId} />
          <input type="hidden" name="was" value={was} />
          <Field label={w.stage} htmlFor="stageId">
            <select id="stageId" name="stageId" defaultValue={stageId} required>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={w.nowWith} htmlFor="officerId">
            <select id="officerId" name="officerId" defaultValue={officerId}>
              <option value="">{w.nobody}</option>
              {officers.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={w.day} htmlFor="day">
            <TextInput name="day" type="date" defaultValue={today} max={today} min={minDay || undefined} required />
          </Field>
          <Field label={w.spentSoFar} htmlFor="spent" hint={fmt(w.spentHint, { amount: spent })}>
            <TextInput name="spent" inputMode="numeric" autoComplete="off" maxLength={20} hint />
          </Field>
          <Field label={w.note} htmlFor="note">
            <TextInput name="note" autoComplete="off" maxLength={500} />
          </Field>
        </ActionForm>
      </Sheet>
    </>
  );
}

const QUICK = [3, 5, 7, 10, 15, 30];

/** ദിവസം കൂട്ടുക: lengthens only the hold the page shows. */
export function AddDaysSheet({ workId, moveId, shown }: { workId: string; moveId: string; shown: number }) {
  const w = useT().work;
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState("7");
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        {w.addDays}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.addDays}>
        <h2 className="sheet-title">{w.howManyDays}</h2>
        <ActionForm
          action={submitDays}
          submit={w.add}
          working={w.saving}
          secondary={
            <button type="button" className="btn-big btn-sec" onClick={() => setOpen(false)}>
              {w.cancel}
            </button>
          }
        >
          <input type="hidden" name="workId" value={workId} />
          <input type="hidden" name="moveId" value={moveId} />
          <input type="hidden" name="shown" value={shown} />
          <div className="day-chips" role="group" aria-label={w.howManyDays}>
            {QUICK.map((n) => (
              <button key={n} type="button" aria-pressed={days === String(n)} onClick={() => setDays(String(n))}>
                {n}
              </button>
            ))}
          </div>
          <Field label={w.otherDays} htmlFor="days">
            <TextInput name="days" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} maxLength={3} autoComplete="off" />
          </Field>
        </ActionForm>
      </Sheet>
    </>
  );
}

/** A quiet red line that asks once more before taking the work off. */
export function RemoveWorkSheet({ id, version, name }: { id: string; version: number; name: string }) {
  const w = useT().work;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="work-remove press" onClick={() => setOpen(true)}>
        {w.remove}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={w.remove}>
        <h2 className="sheet-title">{w.remove}</h2>
        <p className="note">{fmt(w.removeAsk, { name })}</p>
        <ActionForm
          action={deleteWork}
          submit={w.removeYes}
          working={w.saving}
          secondary={
            <button type="button" className="btn-big btn-sec" onClick={() => setOpen(false)}>
              {w.cancel}
            </button>
          }
        >
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="version" value={version} />
        </ActionForm>
      </Sheet>
    </>
  );
}
