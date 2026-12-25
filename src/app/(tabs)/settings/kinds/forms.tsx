"use client";

import { ActionForm, AskForm, Field, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { KIND_NAME_MAX } from "@/lib/kinds";
import { dropKind, saveKind } from "./actions";

export function KindForm({ kind }: { kind?: { code: string; version: number; name: string } }) {
  const w = useT().kindSet;
  return (
    <ActionForm action={saveKind} submit={kind ? w.save : w.add} working={w.saving} className="form-card" keep>
      {kind ? (
        <>
          <input type="hidden" name="code" value={kind.code} />
          <input type="hidden" name="version" value={kind.version} />
        </>
      ) : null}
      <Field label={w.name} htmlFor="newKind">
        <TextInput name="newKind" defaultValue={kind?.name} maxLength={KIND_NAME_MAX} autoComplete="off" required />
      </Field>
    </ActionForm>
  );
}

export function KindRemove({ code }: { code: string }) {
  const t = useT();
  return (
    <AskForm action={dropKind} ask={t.ask.remove} about={t.kindSet.removeNote} values={{ code }} className="prog-delete press">
      {t.kindSet.remove}
    </AskForm>
  );
}
