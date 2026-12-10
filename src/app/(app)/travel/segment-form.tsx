"use client";

import Link from "next/link";
import { ActionForm, FormActions, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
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
  return (
    <ActionForm action={saveSegment}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <input type="hidden" name="journeyId" value={values.journeyId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="From" name="fromPlace" required defaultValue={values.fromPlace} />
        <TextField label="To" name="toPlace" required defaultValue={values.toPlace} />
        <TextField label="Departure" name="departAt" type="datetime-local" required defaultValue={values.departAt} hint="India time (IST)" />
        <TextField label="Arrival" name="arriveAt" type="datetime-local" required defaultValue={values.arriveAt} />
      </div>
      <SegmentFields values={values} fleet={fleet} />
      <TextAreaField label="Notes" name="notes" defaultValue={values.notes} />
      <FormActions>
        <Link href={`/travel/${values.journeyId}`} className={buttonClass("secondary")}>
          Cancel
        </Link>
        <SubmitButton>{values.id ? "Save leg" : "Add leg"}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
