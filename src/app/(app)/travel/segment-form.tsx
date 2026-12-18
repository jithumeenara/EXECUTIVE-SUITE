"use client";

import Link from "next/link";
import { ActionForm, FormActions, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { useT } from "@/i18n/client";
import { saveSegment } from "./actions";
import { SegmentFields, type FleetOptions, type SegmentValues } from "./segment-fields";

export interface SegmentFormValues extends SegmentValues {
  id?: string;
  journeyId: string;
  fromPlace: string;
  toPlace: string;
  departAt: string;
  arriveAt: string;
  notes: string;
}

export function SegmentForm({ values, fleet }: { values: SegmentFormValues; fleet?: FleetOptions }) {
  const t = useT().travel.legForm;
  return (
    <ActionForm action={saveSegment}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <input type="hidden" name="journeyId" value={values.journeyId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t.from} name="fromPlace" required defaultValue={values.fromPlace} />
        <TextField label={t.to} name="toPlace" required defaultValue={values.toPlace} />
        <TextField label={t.departure} name="departAt" type="datetime-local" required defaultValue={values.departAt} hint={t.ist} />
        <TextField label={t.arrival} name="arriveAt" type="datetime-local" required defaultValue={values.arriveAt} />
      </div>
      <SegmentFields values={values} fleet={fleet} />
      <TextAreaField label={t.notes} name="notes" defaultValue={values.notes} />
      <FormActions>
        <Link href={`/travel/${values.journeyId}`} className={buttonClass("secondary")}>
          {t.cancel}
        </Link>
        <SubmitButton>{values.id ? t.save : t.add}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
