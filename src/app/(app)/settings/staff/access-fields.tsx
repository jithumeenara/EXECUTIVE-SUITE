"use client";

import { useId, useState, type ReactNode } from "react";
import { TextField } from "@/components/form";
import { cn } from "@/components/ui";
import { SCHEDULE_RANGES, TRAVEL_SCOPES, type LoginKind, type ScheduleRange, type TravelScope } from "@/lib/staff-access";
import { useT } from "@/i18n/client";

export interface AccessValues {
  range: ScheduleRange;
  travel: TravelScope;
  markTrips: boolean;
  markProgrammes: boolean;
  seeContacts: boolean;
  kind: LoginKind;
}

/** How long one person's login works: until a day, or with no end. */
export interface LoginEnd {
  lasts: "until" | "always";
  /** The last day, or the day offered first. */
  day: string;
  today: string;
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
            <input type="radio" name={name} value={o.value} defaultChecked={value === o.value} onChange={() => onChange?.(o.value)} className="size-4 shrink-0 accent-fill" />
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
      <input type="checkbox" name={name} defaultChecked={checked} className="size-5 shrink-0 accent-fill" />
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
 * `end`: for one person, never a whole category. They can also work as an Admin, and a limited login
 * can be for a few days. `children` (for whom) are hidden for an Admin, who works for every executive.
 * `allowAdmin`: "Works as Admin" is offered only to the Global Administrator (the server checks it too).
 */
export function AccessFields({ values, end, allowAdmin = false, children }: { values: AccessValues; end?: LoginEnd; allowAdmin?: boolean; children?: ReactNode }) {
  const t = useT().staffLogin;
  const [kind, setKind] = useState<string>(values.kind);
  const [lasts, setLasts] = useState<string>(end?.lasts ?? "always");
  const may = useId();
  return (
    <div className="space-y-4">
      <Choice
        legend={t.kind}
        name="kind"
        value={values.kind}
        onChange={setKind}
        options={[
          { value: "limited", label: t.kindOwn, hint: t.kindOwnHint },
          { value: "pa", label: t.kindPa, hint: t.kindPaHint },
          ...(end && allowAdmin ? [{ value: "admin", label: t.kindAdmin, hint: t.kindAdminHint }] : []),
        ]}
      />
      {/* Kept in the page when hidden, so the choices are still sent and come back when switched. */}
      <div className={cn("space-y-4", kind !== "limited" && "hidden")}>
        {end && (
          <div className="space-y-3">
            <Choice
              legend={t.lasts}
              name="lasts"
              value={end.lasts}
              onChange={setLasts}
              options={[
                { value: "until", label: t.lastsUntil, hint: t.lastsUntilHint },
                { value: "always", label: t.lastsAlways, hint: t.lastsAlwaysHint },
              ]}
            />
            {lasts === "until" && <TextField label={t.until} name="until" type="date" required={kind === "limited"} min={end.today} defaultValue={end.day} hint={t.untilHint} />}
          </div>
        )}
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
      {children && <div className={cn(kind === "admin" && "hidden")}>{children}</div>}
    </div>
  );
}
