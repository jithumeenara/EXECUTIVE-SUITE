"use client";

import Link from "next/link";
import { useState } from "react";
import { Check } from "lucide-react";
import { ActionForm, FormActions, QuickActionForm, SubmitButton, TextAreaField, TextField, useFormCtx, useSay } from "@/components/form";
import { buttonClass, cn } from "@/components/ui";
import { fmt } from "@/i18n";
import { useT } from "@/i18n/client";
import type { CategoryView } from "@/server/staff-categories";
import { endStaffTelegram, saveStaffMember } from "./actions";

export interface StaffValues {
  id?: string;
  categoryId: string;
  name: string;
  phone: string;
  kind: "PERSONAL" | "RELIEF";
  licenceNumber: string;
  licenceExpiry: string;
  notes: string;
  active: boolean;
  /** updatedAt when the page was shown (edit only). */
  shownAt?: string;
}

/**
 * One form for a staff member without a login. The category comes first and decides the rest:
 * its licence (number and date) and, for a driving category, personal or relief driver.
 */
export function StaffForm({ values, categories, canAddCategory }: { values: StaffValues; categories: CategoryView[]; canAddCategory?: boolean }) {
  const t = useT();
  const s = t.staff;
  const [categoryId, setCategoryId] = useState(values.categoryId);
  const category = categories.find((c) => c.id === categoryId) ?? null;
  // The saved licence belongs to the saved category: another category starts with empty licence
  // fields, and the person is told that saving removes the old licence details.
  const sameCategory = categoryId === values.categoryId;
  const savedLicence = categories.find((c) => c.id === values.categoryId)?.licence ?? null;
  const licenceWillGo = Boolean(values.id && !sameCategory && savedLicence && (values.licenceNumber || values.licenceExpiry));
  return (
    <ActionForm action={saveStaffMember}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {values.shownAt && <input type="hidden" name="shownAt" value={values.shownAt} />}

      <Choice
        legend={s.category}
        name="categoryId"
        required
        value={categoryId}
        onChange={setCategoryId}
        options={categories.map((c) => ({ value: c.id, label: c.label }))}
        after={
          canAddCategory && (
            <Link href="/settings/system#section-staff-categories" className="inline-flex min-h-11 items-center text-sm font-semibold text-muted underline-offset-2 hover:text-ink hover:underline">
              + {s.newCategory}
            </Link>
          )
        }
      />
      {licenceWillGo && savedLicence && <p className="-mt-2 text-sm font-medium text-warning-600">{fmt(s.licenceWillGo, { licence: savedLicence })}</p>}

      <TextField label={s.name} name="name" required defaultValue={values.name} maxLength={120} autoComplete="off" />
      <TextField label={s.phone} name="phone" type="tel" inputMode="tel" defaultValue={values.phone} hint={s.phoneHint} autoComplete="off" />

      {category?.drives && (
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
      )}

      {category?.licence && (
        <div key={categoryId} className="grid gap-4 sm:grid-cols-2">
          <TextField label={fmt(s.licenceNumberOf, { licence: category.licence })} name="licenceNumber" defaultValue={sameCategory ? values.licenceNumber : ""} maxLength={30} hint={s.licenceNumberHint} autoComplete="off" />
          <TextField label={fmt(s.licenceExpiryOf, { licence: category.licence })} name="licenceExpiry" type="date" defaultValue={sameCategory ? values.licenceExpiry : ""} hint={s.licenceExpiryHint} />
        </div>
      )}

      <TextAreaField label={s.notes} name="notes" defaultValue={values.notes} maxLength={1000} hint={s.notesHint} />

      {values.id && (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="active" defaultChecked={values.active} className="mt-0.5 size-5 shrink-0 accent-fill" />
          <span>
            <span className="font-semibold">{s.active}</span>
            <span className="block text-muted">{s.activeHint}</span>
          </span>
        </label>
      )}

      <FormActions>
        <Link href="/settings/staff" className={buttonClass("secondary")}>
          {t.common.cancel}
        </Link>
        <SubmitButton>{values.id ? t.common.save : s.addStaff}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}

/** Choices as large buttons (radio inputs, so the form also works without JavaScript). */
function Choice({
  legend,
  name,
  hint,
  required,
  after,
  options,
  value,
  defaultValue,
  onChange,
}: {
  legend: string;
  name: string;
  hint?: string;
  required?: boolean;
  /** Shown under the choices (e.g. a link to add another). */
  after?: React.ReactNode;
  options: { value: string; label: string }[];
  value?: string;
  defaultValue?: string;
  onChange?: (v: string) => void;
}) {
  const { state } = useFormCtx();
  const say = useSay();
  const error = state.fieldErrors?.[name];
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1.5 block text-sm font-semibold text-ink-soft">
        {legend}
        {required && <span className="text-brand-600"> *</span>}
      </legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className="group relative flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface px-3 py-2 text-center text-sm font-semibold text-ink-soft transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.98] motion-reduce:transform-none pointer-coarse:min-h-[44px] has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:text-brand-700 has-checked:ring-1 has-checked:ring-brand-600 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-600"
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              required={required}
              className="sr-only"
              {...(value !== undefined ? { checked: value === o.value, onChange: () => onChange?.(o.value) } : { defaultChecked: defaultValue === o.value })}
            />
            <Check className="hidden size-4 shrink-0 group-has-checked:block" aria-hidden="true" />
            <span className="min-w-0">{o.label}</span>
          </label>
        ))}
      </div>
      {error ? <p className={cn("text-sm font-medium text-brand-700")}>{say(error)}</p> : hint && <p className="text-xs text-muted">{hint}</p>}
      {after}
    </fieldset>
  );
}

/** Ends the staff member's Telegram link. */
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
