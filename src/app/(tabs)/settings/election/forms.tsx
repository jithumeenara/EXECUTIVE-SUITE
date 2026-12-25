"use client";

import { Icon } from "@/components/ui/icons";
import { ActionForm, Field, AskForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { deleteElection, submitElection } from "../funds/actions";

export function ElectionForm() {
  const t = useT();
  const f = t.fundSet;
  return (
    <ActionForm action={submitElection} submit={f.electionAdd} working={f.saving} className="form-card" keep>
      <div className="two">
        <Field label={f.from} htmlFor="from">
          <TextInput name="from" type="date" required />
        </Field>
        <Field label={f.to} htmlFor="to">
          <TextInput name="to" type="date" required />
        </Field>
      </div>
    </ActionForm>
  );
}

export function RemoveElection({ id, label }: { id: string; label: string }) {
  const t = useT();
  return (
    <AskForm action={deleteElection} ask={t.ask.remove} about={label} values={{ id }} className="icon-btn is-remove press" label={`${t.fundSet.remove}: ${label}`}>
      <Icon name="remove" />
    </AskForm>
  );
}
