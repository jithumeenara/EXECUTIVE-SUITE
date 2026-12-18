"use client";

import Link from "next/link";
import { ActionForm, FormActions, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { JOURNEY_STATUSES, directionsUrl } from "@/lib/labels";
import { useT } from "@/i18n/client";
import { saveJourney } from "./actions";
import { SegmentFields, emptySegment, type FleetOptions } from "./segment-fields";

export interface JourneyFormValues {
  id?: string;
  executiveId: string;
  fromProgrammeId: string;
  toProgrammeId: string;
  origin: string;
  destination: string;
  plannedDeparture: string;
  plannedArrival: string;
  status: string;
  notes: string;
}

export function JourneyForm({
  values,
  executives,
  programmes,
  cancelHref,
  hint,
  fleet,
  driverId,
}: {
  values: JourneyFormValues;
  executives: { value: string; label: string }[];
  programmes: { value: string; label: string }[];
  cancelHref: string;
  hint?: string;
  fleet?: FleetOptions;
  /** The driver of the day: chosen from the start, and can be changed. */
  driverId?: string;
}) {
  const tr = useT().travel;
  const t = tr.journeyForm;
  const directions = values.origin && values.destination ? directionsUrl(values.origin, values.destination) : null;
  return (
    <ActionForm action={saveJourney}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {executives.length > 1 ? (
        <SelectField label={t.executive} name="executiveId" defaultValue={values.executiveId} options={executives} />
      ) : (
        <input type="hidden" name="executiveId" value={values.executiveId} />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t.after} name="fromProgrammeId" defaultValue={values.fromProgrammeId} placeholder={t.afterNone} options={programmes} />
        <SelectField label={t.before} name="toProgrammeId" defaultValue={values.toProgrammeId} placeholder={t.beforeNone} options={programmes} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t.from} name="origin" required defaultValue={values.origin} placeholder={t.fromPlaceholder} />
        <TextField label={t.to} name="destination" required defaultValue={values.destination} placeholder={t.toPlaceholder} />
      </div>
      {directions && (
        <p className="-mt-2 text-sm">
          <a href={directions} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 hover:underline">
            {t.directions}
          </a>{" "}
          <span className="text-muted">{t.thenEnter}</span>
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t.departure} name="plannedDeparture" type="datetime-local" required defaultValue={values.plannedDeparture} hint={t.ist} />
        <TextField label={t.arrival} name="plannedArrival" type="datetime-local" required defaultValue={values.plannedArrival} hint={hint ?? t.arrivalHint} />
      </div>
      <SelectField label={t.status} name="status" defaultValue={values.status} options={JOURNEY_STATUSES.map((s) => ({ value: s, label: tr.journeyStatus[s] }))} />
      {!values.id && <SegmentFields values={{ ...emptySegment, driverId }} fleet={fleet} />}
      <TextAreaField label={t.notes} name="notes" defaultValue={values.notes} />
      <FormActions>
        <Link href={cancelHref} className={buttonClass("secondary")}>
          {t.cancel}
        </Link>
        <SubmitButton>{values.id ? t.save : t.plan}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
