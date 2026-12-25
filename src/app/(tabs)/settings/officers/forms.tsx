"use client";

import { ActionForm, Field, QuickForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { submitOfficer, toggleOfficer } from "./actions";

export function OfficerForm({ officer }: { officer?: { id: string; version: number; name: string; designation: string; office: string; phone: string } }) {
  const t = useT();
  const f = t.fundSet;
  return (
    <ActionForm action={submitOfficer} submit={officer ? f.save : f.officerNew} working={f.saving} className="form-card" keep>
      {officer ? (
        <>
          <input type="hidden" name="id" value={officer.id} />
          <input type="hidden" name="version" value={officer.version} />
          <input type="hidden" name="phoneWas" value={officer.phone} />
        </>
      ) : null}
      <Field label={f.officerName} htmlFor="name">
        <TextInput name="name" defaultValue={officer?.name} maxLength={120} autoComplete="off" required />
      </Field>
      <Field label={f.designation} htmlFor="designation">
        <TextInput name="designation" defaultValue={officer?.designation} maxLength={120} autoComplete="off" />
      </Field>
      <Field label={f.office} htmlFor="office">
        <TextInput name="office" defaultValue={officer?.office} maxLength={200} autoComplete="off" />
      </Field>
      <Field label={f.phone} htmlFor="phone" hint={f.phoneHint}>
        <TextInput name="phone" type="tel" inputMode="tel" defaultValue={officer?.phone} maxLength={20} autoComplete="off" hint />
      </Field>
    </ActionForm>
  );
}

export function OfficerSwitch({ id, active }: { id: string; active: boolean }) {
  const t = useT();
  return (
    <QuickForm action={toggleOfficer} values={{ id, on: active ? "0" : "1" }} className={`btn-big ${active ? "btn-sec" : "btn-pri"}`}>
      {active ? t.fundSet.switchOff : t.fundSet.switchOn}
    </QuickForm>
  );
}
