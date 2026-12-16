"use client";

import Link from "next/link";
import { ActionForm, FormActions, SelectField, SubmitButton, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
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
  return (
    <ActionForm action={saveExecutive}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <TextField label="Name" name="name" required defaultValue={values.name} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Designation" name="designation" defaultValue={values.designation} placeholder="e.g. Minister for Fisheries" />
        <TextField label="Phone" name="phone" type="tel" defaultValue={values.phone} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {accounts ? (
          <SelectField
            label="Linked login"
            name="userId"
            defaultValue={values.userId}
            placeholder="No login (PA manages everything)"
            options={accounts}
            hint="Only accounts with the Executive role are listed."
          />
        ) : (
          <div>
            <p className="text-sm font-semibold text-ink-soft">Linked login</p>
            <p className="mt-2 text-ink">{linkedLogin ?? "No login"}</p>
            <p className="mt-1 text-xs text-muted">Only a Global Administrator or an Admin can change this.</p>
          </div>
        )}
        <TextField
          label="Buffer before programmes (minutes)"
          name="defaultBufferMinutes"
          type="number"
          min={0}
          max={180}
          required
          defaultValue={values.defaultBufferMinutes}
          hint="Spare time kept before each programme for parking, security and greeting."
        />
      </div>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="active" defaultChecked={values.active} className="size-4 accent-brand-600" />
        Active (shown in schedules)
      </label>
      <FormActions>
        <Link href="/settings/executives" className={buttonClass("secondary")}>
          Cancel
        </Link>
        <SubmitButton>{values.id ? "Save" : "Add executive"}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}

/** Primary and backup PAs for one executive (administrators). */
export function PaAssignmentForm({ executiveId, pas, primary, backups }: { executiveId: string; pas: { value: string; label: string }[]; primary: string; backups: string[] }) {
  return (
    <ActionForm action={saveExecutivePas}>
      <input type="hidden" name="executiveId" value={executiveId} />
      <SelectField label="Primary PA" name="primary" defaultValue={primary} options={[{ value: "", label: "No primary PA" }, ...pas]} hint="The executive sees this PA as their contact." />
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-ink-soft">Backup PAs</legend>
        {pas.length === 0 && <p className="text-sm text-muted">No PA accounts yet.</p>}
        {pas.map((p) => (
          <label key={p.value} className="flex min-h-11 pointer-coarse:min-h-[44px] items-center gap-3 rounded-lg border border-line px-3 text-sm">
            <input type="checkbox" name="backups" value={p.value} defaultChecked={backups.includes(p.value)} className="size-4 accent-brand-600" />
            {p.label}
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-muted">Only PAs listed here see this executive&apos;s programmes, travel and finance. Administrators see everything.</p>
      <SubmitButton>Save PAs</SubmitButton>
    </ActionForm>
  );
}
