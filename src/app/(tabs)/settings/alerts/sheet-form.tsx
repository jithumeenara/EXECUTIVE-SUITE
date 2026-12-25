"use client";

import { ActionForm, Field } from "@/components/form";
import { TimeField } from "@/components/time-field";
import { useT } from "@/i18n/client";
import { saveSheet } from "./actions";

/** When the day's schedule goes out, and who gets it besides the member and the PAs. */
export function SheetForm({ time, people }: { time: string; people: { id: string; name: string; daySheet: boolean }[] }) {
  const w = useT().alertsPage;
  return (
    <ActionForm action={saveSheet} submit={w.save} working={w.saving} className="form-card" keep>
      <input type="hidden" name="timeWas" value={time} />
      <Field label={w.sheetTime} htmlFor="sheetTime">
        <TimeField name="sheetTime" value={time} required />
      </Field>
      <fieldset className="field">
        <legend>{w.sheetPeople}</legend>
        <p className="field-hint">{people.length ? w.sheetPeopleNote : w.sheetNobody}</p>
        {people.map((p) => (
          <label key={p.id} className="fs-check">
            <input type="hidden" name="shown" value={`${p.id}:${p.daySheet ? 1 : 0}`} />
            <input type="checkbox" name="person" value={p.id} defaultChecked={p.daySheet} />
            <span>{p.name}</span>
          </label>
        ))}
      </fieldset>
    </ActionForm>
  );
}
