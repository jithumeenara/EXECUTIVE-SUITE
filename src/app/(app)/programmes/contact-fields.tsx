"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { MAX_CONTACTS, contactField } from "@/lib/programme-contacts";

export interface ContactFormValue {
  name: string;
  role: string;
  phone: string;
  /** A saved phone that could not be read: kept unless a new one is typed. */
  keepId?: string;
}

/** Up to MAX_CONTACTS people to call (name, role, phone). Empty rows are ignored on save. */
export function ContactFields({ initial }: { initial: ContactFormValue[] }) {
  const [rows, setRows] = useState(() => (initial.length > 0 ? initial : [{ name: "", role: "", phone: "" }]).slice(0, MAX_CONTACTS).map((c, key) => ({ ...c, key })));

  return (
    <fieldset className="space-y-3 rounded-lg border border-line p-4">
      <legend className="px-1 text-sm font-semibold">People to contact</legend>
      <p className="text-sm text-muted">Organiser, venue contact or reception. Phones are shown only to people who can see this programme, with a Call button.</p>
      {rows.map((row, i) => (
        <div key={row.key} className="space-y-3 border-t border-line pt-3 first-of-type:border-t-0 first-of-type:pt-0" role="group" aria-label={`Contact ${i + 1}`}>
          <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
            <TextField label={`Name${rows.length > 1 ? ` (contact ${i + 1})` : ""}`} name={contactField(i, "name")} defaultValue={row.name} maxLength={120} autoComplete="off" />
            <TextField label="Role" name={contactField(i, "role")} defaultValue={row.role} maxLength={60} placeholder="e.g. Organiser" autoComplete="off" />
          </div>
          <div className="flex items-end gap-2">
            {row.keepId && <input type="hidden" name={contactField(i, "keep")} value={row.keepId} />}
            <TextField
              label="Phone"
              name={contactField(i, "phone")}
              type="tel"
              inputMode="tel"
              defaultValue={row.phone}
              autoComplete="off"
              className="flex-1"
              hint={row.keepId ? "The saved number could not be read. Leave empty to keep it, or type it again." : undefined}
            />
            {rows.length > 1 && (
              <button
                type="button"
                className={buttonClass("ghost", "sm", "mb-1")}
                aria-label={`Remove contact ${i + 1}`}
                onClick={() => setRows((r) => r.filter((x) => x.key !== row.key))}
              >
                <X className="size-4" aria-hidden="true" /> Remove
              </button>
            )}
          </div>
        </div>
      ))}
      {rows.length < MAX_CONTACTS && (
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setRows((r) => [...r, { name: "", role: "", phone: "", key: Math.max(-1, ...r.map((x) => x.key)) + 1 }])}>
          <Plus className="size-4" aria-hidden="true" /> Add another contact
        </button>
      )}
    </fieldset>
  );
}
