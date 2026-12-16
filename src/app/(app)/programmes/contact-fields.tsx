"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { fmt } from "@/i18n";
import { useT } from "@/i18n/client";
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
  const t = useT().programmeForm;
  const [rows, setRows] = useState(() => (initial.length > 0 ? initial : [{ name: "", role: "", phone: "" }]).slice(0, MAX_CONTACTS).map((c, key) => ({ ...c, key })));

  return (
    <div className="space-y-4">
      {rows.map((row, i) => (
        <div key={row.key} className="space-y-3 border-t border-line pt-4 first:border-t-0 first:pt-0" role="group" aria-label={fmt(t.contact, { n: i + 1 })}>
          <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
            <TextField label={rows.length > 1 ? `${t.contactName} ${i + 1}` : t.contactName} name={contactField(i, "name")} defaultValue={row.name} maxLength={120} autoComplete="off" />
            <TextField label={t.contactRole} name={contactField(i, "role")} defaultValue={row.role} maxLength={60} placeholder={t.rolePlaceholder} autoComplete="off" />
          </div>
          <div className="flex items-end gap-2">
            {row.keepId && <input type="hidden" name={contactField(i, "keep")} value={row.keepId} />}
            <TextField
              label={t.contactPhone}
              name={contactField(i, "phone")}
              type="tel"
              inputMode="tel"
              defaultValue={row.phone}
              autoComplete="off"
              className="flex-1"
              hint={row.keepId ? t.phoneKept : undefined}
            />
            {rows.length > 1 && (
              <button
                type="button"
                className={buttonClass("ghost", "sm", "mb-1")}
                aria-label={fmt(t.removeContact, { n: i + 1 })}
                onClick={() => setRows((r) => r.filter((x) => x.key !== row.key))}
              >
                <X className="size-4" aria-hidden="true" /> {t.remove}
              </button>
            )}
          </div>
        </div>
      ))}
      {rows.length < MAX_CONTACTS && (
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setRows((r) => [...r, { name: "", role: "", phone: "", key: Math.max(-1, ...r.map((x) => x.key)) + 1 }])}>
          <Plus className="size-4" aria-hidden="true" /> {t.addContact}
        </button>
      )}
      <p className="text-xs text-muted">{t.contactsHint}</p>
    </div>
  );
}
