"use client";

import Link from "next/link";
import { ActionForm, FormActions, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { useT } from "@/i18n/client";
import { saveVehicle } from "./actions";

function ActiveBox({ defaultChecked }: { defaultChecked: boolean }) {
  const t = useT().travel.fleet.form;
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name="active" defaultChecked={defaultChecked} className="mt-0.5 size-4 accent-fill" />
      <span>
        <span className="font-semibold">{t.active}</span>
        <span className="block text-muted">{t.activeHint}</span>
      </span>
    </label>
  );
}

export interface VehicleValues {
  id?: string;
  registration: string;
  model: string;
  seats: string;
  owner: string;
  insuranceExpiry: string;
  fitnessExpiry: string;
  pucExpiry: string;
  permitExpiry: string;
  defaultDriverId: string;
  notes: string;
  active: boolean;
}

export function VehicleForm({ values, drivers }: { values: VehicleValues; drivers: { value: string; label: string }[] }) {
  const t = useT().travel.fleet.form;
  return (
    <ActionForm action={saveVehicle}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t.registration} name="registration" required defaultValue={values.registration} placeholder={t.registrationPlaceholder} maxLength={20} autoComplete="off" />
        <TextField label={t.model} name="model" defaultValue={values.model} placeholder={t.modelPlaceholder} maxLength={80} />
        <TextField label={t.seats} name="seats" inputMode="numeric" defaultValue={values.seats} />
        <TextField label={t.owner} name="owner" defaultValue={values.owner} hint={t.ownerHint} maxLength={120} />
      </div>
      <fieldset className="space-y-3 rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold text-ink-soft">{t.docsLegend}</legend>
        <p className="text-sm text-muted">{t.docsHint}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t.insurance} name="insuranceExpiry" type="date" defaultValue={values.insuranceExpiry} />
          <TextField label={t.fitness} name="fitnessExpiry" type="date" defaultValue={values.fitnessExpiry} />
          <TextField label={t.puc} name="pucExpiry" type="date" defaultValue={values.pucExpiry} />
          <TextField label={t.permit} name="permitExpiry" type="date" defaultValue={values.permitExpiry} hint={t.permitHint} />
        </div>
      </fieldset>
      <SelectField label={t.usualDriver} name="defaultDriverId" defaultValue={values.defaultDriverId} placeholder={t.none} options={drivers} />
      <TextAreaField label={t.notes} name="notes" defaultValue={values.notes} />
      <ActiveBox defaultChecked={values.active} />
      <FormActions>
        <Link href="/travel/fleet" className={buttonClass("secondary")}>
          {t.cancel}
        </Link>
        <SubmitButton>{values.id ? t.save : t.add}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
