"use client";

import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";
import { useT } from "@/i18n/client";
import { recordTrip } from "../actions";

/** One-tap "Departed now" / "Arrived now", plus a way to enter the right time if a tap was missed. */
export function TripForm({ journeyId, next }: { journeyId: string; next: "departed" | "arrived" | null }) {
  const t = useT().travel.trip;
  return (
    <div className="space-y-3">
      {next && (
        <ActionForm action={recordTrip}>
          <input type="hidden" name="id" value={journeyId} />
          <input type="hidden" name="kind" value={next} />
          <SubmitButton className="w-full sm:w-auto">{next === "departed" ? t.departedNow : t.arrivedNow}</SubmitButton>
        </ActionForm>
      )}
      <details className="rounded-lg border border-line p-3">
        <summary className="cursor-pointer text-sm font-semibold text-brand-700">{t.different}</summary>
        <ActionForm action={recordTrip} className="mt-3">
          <input type="hidden" name="id" value={journeyId} />
          <SelectField
            label={t.what}
            name="kind"
            defaultValue={next ?? "arrived"}
            options={[
              { value: "departed", label: t.departed },
              { value: "arrived", label: t.arrived },
            ]}
          />
          <TextField label={t.time} name="at" type="datetime-local" required hint={t.ist} />
          <SubmitButton variant="secondary">{t.saveTime}</SubmitButton>
        </ActionForm>
      </details>
    </div>
  );
}
