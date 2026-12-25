"use client";

import { ActionForm, Field, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { submitOwnName } from "../actions";

export function NameForm({ name }: { name: string }) {
  const w = useT().profile;
  return (
    <ActionForm action={submitOwnName} submit={w.saveName} working={w.saving} className="form-card" keep>
      <input type="hidden" name="was" value={name} />
      <Field label={w.name} htmlFor="name" hint={w.nameHint}>
        <TextInput key={name} name="name" defaultValue={name} maxLength={80} autoComplete="name" required hint />
      </Field>
    </ActionForm>
  );
}
