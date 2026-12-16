"use client";

import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";
import { useT } from "@/i18n/client";
import { recordTrip } from "../travel/actions";

type End = "departed" | "arrived";

/**
 * One tap: "Departed now", then "Arrived now". On the trip's own page also a way to enter a missed
 * time. `may`: the ends this person drives; nothing is shown for the others.
 */
export function TripButtons({ id, next, may, withTime = false }: { id: string; next: End | null; may: Record<End, boolean>; withTime?: boolean }) {
  const t = useT().staffDay;
  const ends = (["departed", "arrived"] as const).filter((e) => may[e]);
  if (ends.length === 0) return null;
  return (
    <div className="space-y-3">
      {next && may[next] && (
        <ActionForm action={recordTrip}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="kind" value={next} />
          <SubmitButton className="h-12 w-full text-base">{next === "departed" ? t.departedNow : t.arrivedNow}</SubmitButton>
        </ActionForm>
      )}
      {withTime && (
        <details className="rounded-xl border border-line px-3">
          <summary className="flex min-h-11 pointer-coarse:min-h-[44px] cursor-pointer items-center text-sm font-semibold text-ink-soft">{t.otherTime}</summary>
          <ActionForm action={recordTrip} className="pb-3">
            <input type="hidden" name="id" value={id} />
            <SelectField
              label={t.what}
              name="kind"
              defaultValue={next && may[next] ? next : ends[ends.length - 1]}
              options={ends.map((e) => ({ value: e, label: e === "departed" ? t.departed : t.arrivedWord }))}
            />
            <TextField label={t.time} name="at" type="datetime-local" required hint={t.timeHint} />
            <SubmitButton variant="secondary">{t.saveTime}</SubmitButton>
          </ActionForm>
        </details>
      )}
    </div>
  );
}
