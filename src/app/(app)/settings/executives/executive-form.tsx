"use client";

import Link from "next/link";
import { ActionForm, FormActions, SelectField, SubmitButton, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { saveExecutive } from "../actions";

export interface ExecutiveFormValues {
  id?: string;
  name: string;
  designation: string;
  phone: string;
  userId: string;
  defaultBufferMinutes: string;
  active: boolean;
}

export function ExecutiveForm({ values, accounts }: { values: ExecutiveFormValues; accounts: { value: string; label: string }[] }) {
  return (
    <ActionForm action={saveExecutive}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <TextField label="Name" name="name" required defaultValue={values.name} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Designation" name="designation" defaultValue={values.designation} placeholder="e.g. Minister for Fisheries" />
        <TextField label="Phone" name="phone" type="tel" defaultValue={values.phone} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Linked login"
          name="userId"
          defaultValue={values.userId}
          placeholder="No login (PA manages everything)"
          options={accounts}
          hint="Only accounts with the Executive role are listed."
        />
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
