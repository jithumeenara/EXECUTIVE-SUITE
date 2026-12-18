"use client";

import Link from "next/link";
import { ActionForm, FormActions, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { useT } from "@/i18n/client";
import { saveVenue } from "./actions";
import { MapsLinkField } from "./maps-link-field";

export interface VenueFormValues {
  id?: string;
  name: string;
  address: string;
  district: string;
  state: string;
  country: string;
  /** Google's id of the place, kept when it came from Google. */
  placeId?: string;
  latitude: string;
  longitude: string;
  contactName: string;
  contactPhone: string;
  notes: string;
}

export function VenueForm({ values, google }: { values: VenueFormValues; /** The office has a Google Maps key. */ google: boolean }) {
  const t = useT().venues.form;
  return (
    <ActionForm action={saveVenue}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <TextField label={t.name} name="name" required defaultValue={values.name} maxLength={160} />
      <TextAreaField label={t.address} name="address" defaultValue={values.address} rows={2} />
      <MapsLinkField google={google} />
      <input type="hidden" name="placeId" defaultValue={values.placeId ?? ""} />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label={t.country} name="country" defaultValue={values.country} maxLength={80} autoComplete="off" />
        <TextField label={t.state} name="state" defaultValue={values.state} maxLength={80} autoComplete="off" />
        <TextField label={t.district} name="district" defaultValue={values.district} maxLength={80} autoComplete="off" />
        <p className="-mt-2 text-sm text-muted sm:col-span-3">{t.regionHint}</p>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <TextField label={t.latitude} name="latitude" inputMode="decimal" defaultValue={values.latitude} hint={t.latitudeHint} />
        <TextField label={t.longitude} name="longitude" inputMode="decimal" defaultValue={values.longitude} hint={t.longitudeHint} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t.contactName} name="contactName" defaultValue={values.contactName} />
        <TextField label={t.contactPhone} name="contactPhone" type="tel" defaultValue={values.contactPhone} />
      </div>
      <TextAreaField label={t.notes} name="notes" defaultValue={values.notes} hint={t.notesHint} />
      <FormActions>
        <Link href="/venues" className={buttonClass("secondary")}>
          {t.cancel}
        </Link>
        <SubmitButton>{values.id ? t.save : t.add}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
