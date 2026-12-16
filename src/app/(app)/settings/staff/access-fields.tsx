"use client";

import { useId, useState } from "react";
import { cn } from "@/components/ui";
import { SCHEDULE_RANGES, TRAVEL_SCOPES, type ScheduleRange, type TravelScope } from "@/lib/staff-access";
import { useT } from "@/i18n/client";

export interface AccessValues {
  range: ScheduleRange;
  travel: TravelScope;
  markTrips: boolean;
  markProgrammes: boolean;
  seeContacts: boolean;
  worksAsPa: boolean;
}

/** One choice out of two or three, as equal tiles (real radio buttons underneath). */
function Choice({ legend, name, value, options, onChange }: { legend: string; name: string; value: string; options: { value: string; label: string; hint?: string }[]; onChange?: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold text-ink-soft">{legend}</legend>
      <div className={cn("grid gap-2", options.length === 3 ? "sm:grid-cols-3" : "grid-cols-2")}>
        {options.map((o) => (
          <label
            key={o.value}
            className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm transition-[background-color,border-color] duration-150 ease-out has-checked:border-brand-600 has-checked:bg-brand-50 has-focus-visible:ring-2 has-focus-visible:ring-brand-100 pointer-coarse:min-h-[44px]"
          >
            <input type="radio" name={name} value={o.value} defaultChecked={value === o.value} onChange={() => onChange?.(o.value)} className="size-4 shrink-0 accent-brand-600" />
            <span className="min-w-0">
              <span className="block font-semibold leading-snug">{o.label}</span>
              {o.hint && <span className="block text-xs leading-snug text-muted">{o.hint}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Tick({ name, label, hint, checked }: { name: string; label: string; hint: string; checked: boolean }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2.5 text-sm">
      <input type="checkbox" name={name} defaultChecked={checked} className="size-5 shrink-0 accent-brand-600" />
      <span className="min-w-0">
        <span className="block font-semibold">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
    </label>
  );
}

/**
 * What a staff login sees and may do. Used for one person (Settings → Staff) and for the first
 * values of a category (System configuration). "Works as PA" hides the rest: a PA sees it all.
 */
export function AccessFields({ values }: { values: AccessValues }) {
  const t = useT().staffLogin;
  const [pa, setPa] = useState(values.worksAsPa);
  const may = useId();
  return (
    <div className="space-y-4">
      <Choice
        legend={t.kind}
        name="worksAsPa"
        value={values.worksAsPa ? "on" : ""}
        onChange={(v) => setPa(v === "on")}
        options={[
          { value: "", label: t.kindOwn, hint: t.kindOwnHint },
          { value: "on", label: t.kindPa, hint: t.kindPaHint },
        ]}
      />
      {/* Kept in the page when hidden, so the choices are still sent and come back when switched. */}
      <div className={cn("space-y-4", pa && "hidden")}>
        <Choice legend={t.range} name="range" value={values.range} options={SCHEDULE_RANGES.map((r) => ({ value: r, label: t[r] }))} />
        <Choice legend={t.travel} name="travel" value={values.travel} options={TRAVEL_SCOPES.map((s) => ({ value: s, label: s === "OWN" ? t.OWN : t.ALL_TRIPS }))} />
        <div role="group" aria-labelledby={may}>
          <p id={may} className="mb-1.5 text-sm font-semibold text-ink-soft">
            {t.may}
          </p>
          <div className="divide-y divide-line rounded-xl border border-line-strong">
            <Tick name="markTrips" label={t.markTrips} hint={t.markTripsHint} checked={values.markTrips} />
            <Tick name="markProgrammes" label={t.markProgrammes} hint={t.markProgrammesHint} checked={values.markProgrammes} />
            <Tick name="seeContacts" label={t.seeContacts} hint={t.seeContactsHint} checked={values.seeContacts} />
          </div>
        </div>
      </div>
    </div>
  );
}
