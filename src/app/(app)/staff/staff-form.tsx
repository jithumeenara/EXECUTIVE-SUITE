"use client";

import Link from "next/link";
import { useState } from "react";
import { Check } from "lucide-react";
import { ActionForm, FormActions, QuickActionForm, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass, cn } from "@/components/ui";
import { useT } from "@/i18n/client";
import { endStaffTelegram, saveStaffMember } from "./actions";

export interface StaffValues {
  id?: string;
  name: string;
  phone: string;
  isDriver: boolean;
  designation: string;
  kind: "PERSONAL" | "RELIEF";
  licenceNumber: string;
  licenceExpiry: string;
  notes: string;
  active: boolean;
  /** updatedAt when the page was shown (edit only). */
  shownAt?: string;
}

/** One form for a staff member without a login. Driver details show only for drivers. */
export function StaffForm({ values }: { values: StaffValues }) {
  const s = useT().staff;
  const c = useT().common;
  const [driver, setDriver] = useState(values.isDriver);
  return (
    <ActionForm action={saveStaffMember}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {values.shownAt && <input type="hidden" name="shownAt" value={values.shownAt} />}
      <Choice
        legend={s.work}
        name="work"
        value={driver ? "driver" : "other"}
        onChange={(v) => setDriver(v === "driver")}
        options={[
          { value: "driver", label: s.workDriver },
          { value: "other", label: s.workOther },
        ]}
      />

      <TextField label={s.name} name="name" required defaultValue={values.name} maxLength={120} autoComplete="off" />
      <TextField label={s.phone} name="phone" type="tel" inputMode="tel" defaultValue={values.phone} hint={s.phoneHint} autoComplete="off" />

      {driver ? (
        <>
          <Choice
            legend={s.driverKind}
            name="kind"
            hint={s.reliefHint}
            defaultValue={values.kind}
            options={[
              { value: "PERSONAL", label: s.personal },
              { value: "RELIEF", label: s.relief },
            ]}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label={s.licenceNumber} name="licenceNumber" defaultValue={values.licenceNumber} maxLength={30} hint={s.licenceNumberHint} autoComplete="off" />
            <TextField label={s.licenceExpiry} name="licenceExpiry" type="date" defaultValue={values.licenceExpiry} hint={s.licenceExpiryHint} />
          </div>
        </>
      ) : (
        <TextField label={s.designation} name="designation" required defaultValue={values.designation} maxLength={60} hint={s.designationHint} autoComplete="off" />
      )}

      <TextAreaField label={s.notes} name="notes" defaultValue={values.notes} maxLength={1000} hint={s.notesHint} />

      {values.id && (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="active" defaultChecked={values.active} className="mt-0.5 size-5 shrink-0 accent-brand-600" />
          <span>
            <span className="font-semibold">{s.active}</span>
            <span className="block text-muted">{s.activeHint}</span>
          </span>
        </label>
      )}

      <FormActions>
        <Link href="/staff" className={buttonClass("secondary")}>
          {c.cancel}
        </Link>
        <SubmitButton>{values.id ? c.save : s.addStaff}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}

/** Two or three choices as large segmented buttons (radio inputs, so the form works without JavaScript). */
function Choice({
  legend,
  name,
  hint,
  options,
  value,
  defaultValue,
  onChange,
}: {
  legend: string;
  name: string;
  hint?: string;
  options: { value: string; label: string }[];
  value?: string;
  defaultValue?: string;
  onChange?: (v: string) => void;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1.5 block text-sm font-semibold text-ink-soft">{legend}</legend>
      <div className={cn("grid gap-2", options.length === 2 ? "grid-cols-2" : "grid-cols-3")}>
        {options.map((o) => (
          <label
            key={o.value}
            className="group relative flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface px-3 text-center text-sm font-semibold text-ink-soft transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.98] motion-reduce:transform-none pointer-coarse:min-h-[44px] has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:text-brand-700 has-checked:ring-1 has-checked:ring-brand-600 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-600"
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              className="sr-only"
              {...(value !== undefined ? { checked: value === o.value, onChange: () => onChange?.(o.value) } : { defaultChecked: defaultValue === o.value })}
            />
            <Check className="hidden size-4 shrink-0 group-has-checked:block" aria-hidden="true" />
            {o.label}
          </label>
        ))}
      </div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </fieldset>
  );
}

/** Ends the staff member's Telegram link (office staff only; the page checks). */
export function EndTelegramButton({ id }: { id: string }) {
  const s = useT().staff;
  return (
    <QuickActionForm action={endStaffTelegram}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" className={buttonClass("secondary", "sm")}>
        {s.telegramEnd}
      </button>
    </QuickActionForm>
  );
}
