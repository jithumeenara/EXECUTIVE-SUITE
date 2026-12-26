"use client";

import { ActionForm, Field, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { saveLimits } from "./actions";

export function LimitsForm({ limits }: { limits: { key: "decisionDays" | "completionDays" | "noPaymentDays" | "leadMinutes" | "wayKm" | "wayFinished" | "flightMinutes" | "trainMinutes" | "askAgain"; value: string; usual: number | null }[] }) {
  const w = useT().alertsPage;
  return (
    <ActionForm action={saveLimits} submit={w.save} working={w.saving} className="form-card" keep>
      {limits.map((x) => (
        <Field key={x.key} label={w[x.key]} htmlFor={x.key} hint={x.key === "wayFinished" ? undefined : x.key === "askAgain" ? w.askAgainNote : x.usual === null ? w.usualNone : fmt(w.usual, { n: x.usual })}>
          <input type="hidden" name={`${x.key}Was`} value={x.value} />
          {x.key === "wayFinished" ? (
            <select id={x.key} name={x.key} defaultValue={x.value === "1" ? "1" : ""}>
              <option value="">{w.no}</option>
              <option value="1">{w.yes}</option>
            </select>
          ) : x.key === "askAgain" ? (
            <select id={x.key} name={x.key} defaultValue={x.value || String(x.usual)} aria-describedby={`${x.key}-hint`}>
              {(["2", "1", "0"] as const).map((n) => (
                <option key={n} value={n}>
                  {w.times[n]}
                </option>
              ))}
            </select>
          ) : (
            <TextInput name={x.key} inputMode="numeric" maxLength={4} autoComplete="off" defaultValue={x.value} hint />
          )}
        </Field>
      ))}
    </ActionForm>
  );
}
