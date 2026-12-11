"use client";

import Link from "next/link";
import { ActionForm, FormActions, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { saveVenue } from "./actions";
import { MapsLinkField } from "./maps-link-field";

export interface VenueFormValues {
  id?: string;
  name: string;
  address: string;
  district: string;
  latitude: string;
  longitude: string;
  contactName: string;
  contactPhone: string;
  notes: string;
}

export function VenueForm({ values }: { values: VenueFormValues }) {
  return (
    <ActionForm action={saveVenue}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <TextField label="Venue name" name="name" required defaultValue={values.name} maxLength={160} />
      <TextAreaField label="Address" name="address" defaultValue={values.address} rows={2} />
      <MapsLinkField />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <TextField label="District" name="district" defaultValue={values.district} className="col-span-2 sm:col-span-1" />
        <TextField label="Latitude" name="latitude" inputMode="decimal" defaultValue={values.latitude} hint="Optional, e.g. 8.7379" />
        <TextField label="Longitude" name="longitude" inputMode="decimal" defaultValue={values.longitude} hint="Optional, e.g. 76.7163" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Contact person" name="contactName" defaultValue={values.contactName} />
        <TextField label="Contact phone" name="contactPhone" type="tel" defaultValue={values.contactPhone} />
      </div>
      <TextAreaField label="Notes" name="notes" defaultValue={values.notes} hint="Parking, entry gate, security instructions…" />
      <FormActions>
        <Link href="/venues" className={buttonClass("secondary")}>
          Cancel
        </Link>
        <SubmitButton>{values.id ? "Save venue" : "Add venue"}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
