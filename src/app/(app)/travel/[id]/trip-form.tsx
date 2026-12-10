"use client";

import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";
import { recordTrip } from "../actions";

/** One-tap "Departed now" / "Arrived now", plus a way to enter the right time if a tap was missed. */
export function TripForm({ journeyId, next }: { journeyId: string; next: "departed" | "arrived" | null }) {
  return (
    <div className="space-y-3">
      {next && (
        <ActionForm action={recordTrip}>
          <input type="hidden" name="id" value={journeyId} />
          <input type="hidden" name="kind" value={next} />
          <SubmitButton className="w-full sm:w-auto">{next === "departed" ? "Departed now" : "Arrived now"}</SubmitButton>
        </ActionForm>
      )}
      <details className="rounded-lg border border-line p-3">
        <summary className="cursor-pointer text-sm font-semibold text-brand-700">Enter a different time</summary>
        <ActionForm action={recordTrip} className="mt-3">
          <input type="hidden" name="id" value={journeyId} />
          <SelectField
            label="What"
            name="kind"
            defaultValue={next ?? "arrived"}
            options={[
              { value: "departed", label: "Departed" },
              { value: "arrived", label: "Arrived" },
            ]}
          />
          <TextField label="Time" name="at" type="datetime-local" required hint="India time (IST)" />
          <SubmitButton variant="secondary">Save time</SubmitButton>
        </ActionForm>
      </details>
    </div>
  );
}
