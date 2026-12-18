"use client";

import { useState } from "react";
import { ActionForm, QuickActionForm, SelectField, SubmitButton, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { useT } from "@/i18n/client";
import { endLending, lendApprovals } from "./lend-actions";

export interface LendOption {
  executiveId: string;
  name: string;
  people: { value: string; label: string }[];
}

/** Hand over the right to approve: executive, one of its backup PAs, first and last day (IST). */
export function LendForm({ options, today, until }: { options: LendOption[]; today: string; until: string }) {
  const t = useT().programmes.lend;
  const [executive, setExecutive] = useState(options[0]?.executiveId ?? "");
  const people = options.find((o) => o.executiveId === executive)?.people ?? [];
  return (
    <ActionForm action={lendApprovals}>
      {options.length > 1 ? (
        <SelectField label={t.executive} name="executiveId" value={executive} onChange={(e) => setExecutive(e.target.value)} options={options.map((o) => ({ value: o.executiveId, label: o.name }))} required />
      ) : (
        <input type="hidden" name="executiveId" value={executive} />
      )}
      <SelectField key={executive} label={t.person} name="userId" options={people} required />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={t.from} name="from" type="date" defaultValue={today} min={today} required />
        <TextField label={t.until} name="until" type="date" defaultValue={until} min={today} required />
      </div>
      <SubmitButton>{t.save}</SubmitButton>
    </ActionForm>
  );
}

/** Ends a hand-over now (or gives it back, for the person who holds it). One tap; a refusal shows below. */
export function EndLending({ id, giveBack }: { id: string; giveBack: boolean }) {
  const t = useT().programmes.lend;
  return (
    <QuickActionForm action={endLending}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" className={buttonClass("secondary", "sm")}>
        {giveBack ? t.giveBack : t.end}
      </button>
    </QuickActionForm>
  );
}
