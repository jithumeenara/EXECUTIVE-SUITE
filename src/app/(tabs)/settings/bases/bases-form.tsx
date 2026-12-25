"use client";

import { saveBases } from "@/app/(tabs)/stay-actions";
import { ActionForm, Field, TextInput } from "@/components/form";
import { HereButton } from "@/components/here-button";
import { useT } from "@/i18n/client";
import type { BaseKind } from "@/lib/stay-rules";

/** `…Found`: the place is on the map; null: no place yet. */
export function BasesForm({ home, office, homeFound, officeFound, usual, version }: { home: string; office: string; homeFound: boolean | null; officeFound: boolean | null; usual: BaseKind; version: string }) {
  const t = useT();
  const w = t.stay;
  const row = (k: BaseKind, value: string, found: boolean | null) => (
    <Field label={k === "home" ? w.homePlace : w.officePlace} htmlFor={k}>
      <input type="hidden" name={`${k}Was`} value={value} />
      <HereButton field={k}>
        <TextInput name={k} defaultValue={value} autoComplete="off" maxLength={2000} placeholder={t.prog.placeHint} />
      </HereButton>
      {found === null ? null : <small className={found ? "field-hint" : "field-hint is-bad"}>{found ? w.onMap : w.noPosition}</small>}
    </Field>
  );
  return (
    <ActionForm action={saveBases} submit={w.save} working={w.saving} className="form-card" keep>
      <input type="hidden" name="was" value={version} />
      {row("home", home, homeFound)}
      {row("office", office, officeFound)}
      <fieldset className="kind-chips">
        <legend>{w.usual}</legend>
        {(["home", "office"] as const).map((k) => (
          <label key={k} className="kind-chip">
            <input type="radio" name="usual" value={k} defaultChecked={usual === k} />
            {w.kinds[k]}
          </label>
        ))}
      </fieldset>
    </ActionForm>
  );
}
