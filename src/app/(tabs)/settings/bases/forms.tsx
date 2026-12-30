"use client";

import { removeBase, submitBase } from "@/app/(tabs)/stay-actions";
import { ActionForm, AskForm, Field, TextInput } from "@/components/form";
import { HereButton } from "@/components/here-button";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { BASE_LABEL_MAX, type BaseKind } from "@/lib/stay-rules";

/** Add or change a home or an office. `usual`: a day usually starts there already. */
export function BaseForm({ kind, base, usual, people }: { kind: BaseKind; base?: { id: string; version: string; label: string; place: string; onMap: boolean; inCharge: string }; usual: boolean; /** Everybody who can be in charge; given to the Global Admin only. */ people?: { id: string; name: string }[] }) {
  const t = useT();
  const w = t.stay;
  return (
    <ActionForm action={submitBase} submit={w.save} working={w.saving} className="form-card" keep>
      <input type="hidden" name="kind" value={kind} />
      {base ? (
        <>
          <input type="hidden" name="id" value={base.id} />
          <input type="hidden" name="version" value={base.version} />
          <input type="hidden" name="placeWas" value={base.place} />
        </>
      ) : null}
      <Field label={w.label} htmlFor="label" hint={w.labelHint}>
        <TextInput name="label" defaultValue={base?.label} maxLength={BASE_LABEL_MAX} autoComplete="off" hint />
      </Field>
      <Field label={w.basePlace} htmlFor="place">
        <HereButton field="place">
          <TextInput name="place" defaultValue={base?.place} autoComplete="off" maxLength={2000} placeholder={t.prog.placeHint} required />
        </HereButton>
        {base ? <small className={base.onMap ? "field-hint" : "field-hint is-bad"}>{base.onMap ? w.onMap : w.noPosition}</small> : null}
      </Field>
      {people ? (
      <Field label={w.inCharge} htmlFor="inCharge" hint={w.inChargeHint}>
        <select id="inCharge" name="inCharge" defaultValue={base?.inCharge ?? ""} aria-describedby="inCharge-hint">
          <option value="">{w.inChargeNone}</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
      ) : null}
      {usual ? null : (
        <label className="fs-check">
          <input type="checkbox" name="usual" value="1" />
          <span>{w.usualTick}</span>
        </label>
      )}
    </ActionForm>
  );
}

export function BaseRemove({ id, version }: { id: string; version: string }) {
  const w = useT().stay;
  return (
    <AskForm action={removeBase} ask={w.baseRemoveAsk} about={w.baseRemoveAbout} values={{ id, version }} className="btn-big btn-sec btn-remove">
      <Icon name="remove" /> {w.baseRemove}
    </AskForm>
  );
}
