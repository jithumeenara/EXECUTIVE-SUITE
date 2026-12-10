"use client";

import Link from "next/link";
import { ActionForm, FormActions, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { JOURNEY_STATUSES, JOURNEY_STATUS, directionsUrl } from "@/lib/labels";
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
}: {
  values: JourneyFormValues;
  executives: { value: string; label: string }[];
  programmes: { value: string; label: string }[];
  cancelHref: string;
  hint?: string;
  fleet?: FleetOptions;
}) {
  const directions = values.origin && values.destination ? directionsUrl(values.origin, values.destination) : null;
  return (
    <ActionForm action={saveJourney}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {executives.length > 1 ? (
        <SelectField label="Executive" name="executiveId" defaultValue={values.executiveId} options={executives} />
      ) : (
        <input type="hidden" name="executiveId" value={values.executiveId} />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="After programme" name="fromProgrammeId" defaultValue={values.fromProgrammeId} placeholder="None (start of day / other)" options={programmes} />
        <SelectField label="Before programme" name="toProgrammeId" defaultValue={values.toProgrammeId} placeholder="None (end of day / other)" options={programmes} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="From" name="origin" required defaultValue={values.origin} placeholder="e.g. Varkala" />
        <TextField label="To" name="destination" required defaultValue={values.destination} placeholder="e.g. Neendakara" />
      </div>
      {directions && (
        <p className="-mt-2 text-sm">
          <a href={directions} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 hover:underline">
            Check drive time on Google Maps ↗
          </a>{" "}
          <span className="text-muted">then enter the times below.</span>
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Departure" name="plannedDeparture" type="datetime-local" required defaultValue={values.plannedDeparture} hint="India time (IST)" />
        <TextField label="Arrival" name="plannedArrival" type="datetime-local" required defaultValue={values.plannedArrival} hint={hint ?? "Include realistic traffic time"} />
      </div>
      <SelectField label="Status" name="status" defaultValue={values.status} options={JOURNEY_STATUSES.map((s) => ({ value: s, label: JOURNEY_STATUS[s].label }))} />
      {!values.id && <SegmentFields values={emptySegment} fleet={fleet} />}
      <TextAreaField label="Notes" name="notes" defaultValue={values.notes} />
      <FormActions>
        <Link href={cancelHref} className={buttonClass("secondary")}>
          Cancel
        </Link>
        <SubmitButton>{values.id ? "Save journey" : "Plan journey"}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
