"use client";

import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { DialogButton } from "@/components/dialog";
import { ActionForm, QuickActionForm, SubmitButton, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { fmt } from "@/i18n";
import { useT } from "@/i18n/client";
import { AccessFields, type AccessValues } from "../staff/access-fields";
import { deleteStaffCategory, saveStaffCategory } from "./category-actions";

export interface CategoryRow {
  id: string;
  name: string;
  nameMl: string | null;
  licenceLabel: string | null;
  licenceLabelMl: string | null;
  drives: boolean;
  people: number;
  /** First choices when someone in this category gets a login. */
  login: AccessValues;
}

const NEW_LOGIN: AccessValues = { range: "TODAY", travel: "OWN", markTrips: true, markProgrammes: false, seeContacts: false, worksAsPa: false };

function CategoryForm({ c }: { c?: CategoryRow }) {
  const t = useT();
  const k = t.staffCategories;
  return (
    // An "add" form is cleared and the popup closes after saving; an edit popup just closes.
    <ActionForm action={saveStaffCategory} closeOnSuccess resetOnSuccess={!c}>
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={k.name} name="name" required defaultValue={c?.name ?? ""} maxLength={40} autoComplete="off" hint={k.nameHint} />
        <TextField label={k.nameMl} name="nameMl" defaultValue={c?.nameMl ?? ""} maxLength={60} autoComplete="off" hint={k.nameMlHint} />
        <TextField label={k.licence} name="licenceLabel" defaultValue={c?.licenceLabel ?? ""} maxLength={40} autoComplete="off" hint={k.licenceHint} />
        <TextField label={k.licenceMl} name="licenceLabelMl" defaultValue={c?.licenceLabelMl ?? ""} maxLength={60} autoComplete="off" hint={k.licenceMlHint} />
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="drives" defaultChecked={c?.drives ?? false} className="mt-0.5 size-5 shrink-0 accent-brand-600" />
        <span>
          <span className="font-semibold">{k.drives}</span>
          <span className="block text-muted">{k.drivesHint}</span>
        </span>
      </label>
      <details className="group rounded-xl border border-line">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">{t.staffLogin.defaults}</span>
          <ChevronDown className="size-4 shrink-0 text-muted transition-transform duration-200 ease-out group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
        </summary>
        <div className="space-y-4 border-t border-line p-3">
          <p className="text-sm text-muted">{t.staffLogin.defaultsHint}</p>
          <AccessFields values={c?.login ?? NEW_LOGIN} />
        </div>
      </details>
      <SubmitButton>{c ? t.common.save : k.add}</SubmitButton>
    </ActionForm>
  );
}

/** The staff categories, each with Edit and (when nobody is in it) Remove. */
export function StaffCategories({ rows }: { rows: CategoryRow[] }) {
  const t = useT();
  const k = t.staffCategories;
  const s = t.staff;
  // Square 44 × 44 icon buttons.
  const iconButton = "size-11 shrink-0 px-0";
  return (
    <div className="space-y-4">
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{k.empty}</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {rows.map((c) => (
            <li key={c.id} className="flex min-h-14 items-center gap-2 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {c.name}
                  {c.nameMl && <span className="font-normal text-muted"> · {c.nameMl}</span>}
                </p>
                <p className="text-xs text-muted">{[c.licenceLabel ?? k.noLicence, c.drives ? k.drivesTag : null, c.people === 1 ? s.countOne : fmt(s.count, { count: c.people })].filter(Boolean).join(" · ")}</p>
              </div>
              <DialogButton label={null} ariaLabel={fmt(k.edit, { name: c.name })} title={fmt(k.edit, { name: c.name })} icon={<Pencil className="size-4" aria-hidden="true" />} variant="secondary" size="sm" className={iconButton}>
                <CategoryForm c={c} />
              </DialogButton>
              {c.people === 0 && (
                <QuickActionForm action={deleteStaffCategory} className="shrink-0">
                  <input type="hidden" name="id" value={c.id} />
                  <button
                    type="submit"
                    aria-label={fmt(k.remove, { name: c.name })}
                    title={fmt(k.remove, { name: c.name })}
                    className={buttonClass("secondary", "sm", `${iconButton} text-brand-700`)}
                    onClick={(e) => {
                      if (!window.confirm(fmt(k.removeConfirm, { name: c.name }))) e.preventDefault();
                    }}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </QuickActionForm>
              )}
            </li>
          ))}
        </ul>
      )}
      <DialogButton label={k.add} title={k.addTitle} icon={<Plus className="size-4" aria-hidden="true" />} variant="secondary">
        <CategoryForm />
      </DialogButton>
    </div>
  );
}
