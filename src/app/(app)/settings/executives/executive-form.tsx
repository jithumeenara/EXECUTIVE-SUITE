"use client";

import Link from "next/link";
import { ActionForm, FormActions, SelectField, SubmitButton, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { useT } from "@/i18n/client";
import { saveExecutive, saveExecutivePas } from "../actions";

export interface ExecutiveFormValues {
  id?: string;
  name: string;
  designation: string;
  phone: string;
  userId: string;
  defaultBufferMinutes: string;
  active: boolean;
}

/** `accounts` null: the person may edit details but not the linked login (shown as `linkedLogin`). */
export function ExecutiveForm({ values, accounts, linkedLogin }: { values: ExecutiveFormValues; accounts: { value: string; label: string }[] | null; linkedLogin?: string | null }) {
  const t = useT().executives.form;
  return (
    <ActionForm action={saveExecutive}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <TextField label={t.name} name="name" required defaultValue={values.name} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t.designation} name="designation" defaultValue={values.designation} placeholder={t.designationPlaceholder} />
        <TextField label={t.phone} name="phone" type="tel" defaultValue={values.phone} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {accounts ? (
          <SelectField
            label={t.linkedLogin}
            name="userId"
            defaultValue={values.userId}
            placeholder={t.noLoginPlaceholder}
            options={accounts}
            hint={t.accountsHint}
          />
        ) : (
          <div>
            <p className="text-sm font-semibold text-ink-soft">{t.linkedLogin}</p>
            <p className="mt-2 text-ink">{linkedLogin ?? t.noLogin}</p>
            <p className="mt-1 text-xs text-muted">{t.onlyAdmin}</p>
          </div>
        )}
        <TextField
          label={t.buffer}
          name="defaultBufferMinutes"
          type="number"
          min={0}
          max={180}
          required
          defaultValue={values.defaultBufferMinutes}
          hint={t.bufferHint}
        />
      </div>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="active" defaultChecked={values.active} className="size-4 accent-fill" />
        {t.activeBox}
      </label>
      <FormActions>
        <Link href="/settings/executives" className={buttonClass("secondary")}>
          {t.cancel}
        </Link>
        <SubmitButton>{values.id ? t.save : t.add}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}

/** Primary and backup PAs for one executive (administrators). */
export function PaAssignmentForm({ executiveId, pas, primary, backups }: { executiveId: string; pas: { value: string; label: string }[]; primary: string; backups: string[] }) {
  const t = useT().executives.pa;
  return (
    <ActionForm action={saveExecutivePas}>
      <input type="hidden" name="executiveId" value={executiveId} />
      <SelectField label={t.primary} name="primary" defaultValue={primary} options={[{ value: "", label: t.noPrimary }, ...pas]} hint={t.primaryHint} />
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-ink-soft">{t.backups}</legend>
        {pas.length === 0 && <p className="text-sm text-muted">{t.noPas}</p>}
        {pas.map((p) => (
          <label key={p.value} className="flex min-h-11 pointer-coarse:min-h-[44px] items-center gap-3 rounded-lg border border-line px-3 text-sm">
            <input type="checkbox" name="backups" value={p.value} defaultChecked={backups.includes(p.value)} className="size-4 accent-fill" />
            {p.label}
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-muted">{t.note}</p>
      <SubmitButton>{t.save}</SubmitButton>
    </ActionForm>
  );
}
