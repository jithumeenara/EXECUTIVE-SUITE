"use client";

import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";
import type { SettingSection, SettingView } from "@/lib/system-settings-defs";
import { saveSettingsSection, testTelegramBot } from "./actions";

/** One section of System configuration. `saved` describes what is stored (secrets only as set/not set). */
export function SettingsSectionForm({ section, saved }: { section: SettingSection; saved: Record<string, SettingView & { updatedLabel?: string }> }) {
  return (
    <ActionForm action={saveSettingsSection} resetOnSuccess={section.fields.some((f) => f.kind === "secret")}>
      <input type="hidden" name="section" value={section.id} />
      {section.fields.map((f) => {
        const s = saved[f.key];
        if (f.kind === "choice") {
          return <SelectField key={f.key} label={f.label} name={f.key} defaultValue={s?.value ?? f.options?.[0]?.value} options={f.options ?? []} hint={f.hint} />;
        }
        if (f.kind === "text") {
          return <TextField key={f.key} label={f.label} name={f.key} defaultValue={s?.value ?? ""} maxLength={f.max} hint={f.hint} autoComplete="off" />;
        }
        return (
          <div key={f.key} className="space-y-2">
            <TextField
              label={f.label}
              name={f.key}
              type="password"
              maxLength={f.max}
              autoComplete="off"
              spellCheck={false}
              placeholder={s?.set ? "Saved. Type a new value to replace it" : "Not set"}
              hint={`${s?.set ? `Saved${s.updatedLabel ? ` ${s.updatedLabel}` : ""}. ` : ""}${f.hint ?? ""}`}
            />
            {s?.set && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name={`clear:${f.key}`} className="size-4 accent-brand-600" />
                Remove the saved {f.label.toLowerCase()}
              </label>
            )}
          </div>
        );
      })}
      <SubmitButton>Save</SubmitButton>
    </ActionForm>
  );
}

export function TelegramCheckForm() {
  return (
    <ActionForm action={testTelegramBot}>
      <p className="text-sm text-muted">Checks the saved token with Telegram. No message is sent.</p>
      <SubmitButton variant="secondary">Check bot token</SubmitButton>
    </ActionForm>
  );
}
