"use client";

import Link from "next/link";
import { ActionForm, FormActions, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { saveDriver, saveVehicle } from "./actions";

function ActiveBox({ defaultChecked, what }: { defaultChecked: boolean; what: string }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name="active" defaultChecked={defaultChecked} className="mt-0.5 size-4 accent-brand-600" />
      <span>
        <span className="font-semibold">Active</span>
        <span className="block text-muted">Untick to stop offering this {what} for new trips. Past trips keep their details.</span>
      </span>
    </label>
  );
}

export interface DriverValues {
  id?: string;
  name: string;
  phone: string;
  licenceNumber: string;
  licenceExpiry: string;
  notes: string;
  active: boolean;
}

export function DriverForm({ values }: { values: DriverValues }) {
  return (
    <ActionForm action={saveDriver}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" name="name" required defaultValue={values.name} maxLength={120} autoComplete="off" />
        <TextField label="Phone" name="phone" type="tel" defaultValue={values.phone} hint="Stored encrypted. Shown to the office and to the executive on trip days." autoComplete="off" />
        <TextField label="Driving licence number" name="licenceNumber" defaultValue={values.licenceNumber} maxLength={30} hint="Optional. Stored encrypted." autoComplete="off" />
        <TextField label="Licence valid until" name="licenceExpiry" type="date" defaultValue={values.licenceExpiry} hint="You are reminded 30 days before." />
      </div>
      <TextAreaField label="Notes" name="notes" defaultValue={values.notes} hint="e.g. agency name, languages, preferred routes" />
      <ActiveBox defaultChecked={values.active} what="driver" />
      <FormActions>
        <Link href="/travel/fleet" className={buttonClass("secondary")}>
          Cancel
        </Link>
        <SubmitButton>{values.id ? "Save driver" : "Add driver"}</SubmitButton>
      </FormActions>
    </ActionForm>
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
  return (
    <ActionForm action={saveVehicle}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Registration number" name="registration" required defaultValue={values.registration} placeholder="e.g. KL 01 AB 1234" maxLength={20} autoComplete="off" />
        <TextField label="Make and model" name="model" defaultValue={values.model} placeholder="e.g. Toyota Innova Crysta" maxLength={80} />
        <TextField label="Seats" name="seats" inputMode="numeric" defaultValue={values.seats} />
        <TextField label="Owner or agency" name="owner" defaultValue={values.owner} hint="Own car, government pool, travel agency…" maxLength={120} />
      </div>
      <fieldset className="space-y-3 rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold text-ink-soft">Documents valid until</legend>
        <p className="text-sm text-muted">You are reminded on the dashboard 30 days before any of these ends.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Insurance" name="insuranceExpiry" type="date" defaultValue={values.insuranceExpiry} />
          <TextField label="Fitness certificate" name="fitnessExpiry" type="date" defaultValue={values.fitnessExpiry} />
          <TextField label="PUC (pollution)" name="pucExpiry" type="date" defaultValue={values.pucExpiry} />
          <TextField label="Permit" name="permitExpiry" type="date" defaultValue={values.permitExpiry} hint="Taxis and hired cars" />
        </div>
      </fieldset>
      <SelectField label="Usual driver" name="defaultDriverId" defaultValue={values.defaultDriverId} placeholder="None" options={drivers} />
      <TextAreaField label="Notes" name="notes" defaultValue={values.notes} />
      <ActiveBox defaultChecked={values.active} what="vehicle" />
      <FormActions>
        <Link href="/travel/fleet" className={buttonClass("secondary")}>
          Cancel
        </Link>
        <SubmitButton>{values.id ? "Save vehicle" : "Add vehicle"}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
