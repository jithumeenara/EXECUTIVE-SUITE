"use client";

import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";
import type { SettingSection, SettingView } from "@/lib/system-settings-defs";
import { fmt } from "@/i18n";
import { useT } from "@/i18n/client";
import { saveSettingsSection, testGoogleMaps, testTelegramBot } from "./actions";

/** One section of System configuration. `saved` describes what is stored (secrets only as set/not set). */
export function SettingsSectionForm({ section, saved }: { section: SettingSection; saved: Record<string, SettingView & { updatedLabel?: string }> }) {
  const t = useT().system.form;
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
              placeholder={s?.set ? t.savedSecret : t.notSet}
              hint={`${s?.set ? `${t.saved}${s.updatedLabel ? ` ${s.updatedLabel}` : ""}. ` : ""}${f.hint ?? ""}`}
            />
            {s?.set && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name={`clear:${f.key}`} className="size-4 accent-fill" />
                {fmt(t.remove, { name: f.label.toLowerCase() })}
              </label>
            )}
          </div>
        );
      })}
      <SubmitButton>{t.save}</SubmitButton>
    </ActionForm>
  );
}

export function TelegramCheckForm() {
  const t = useT().system.form;
  return (
    <ActionForm action={testTelegramBot}>
      <p className="text-sm text-muted">{t.telegramCheckHint}</p>
      <SubmitButton variant="secondary">{t.telegramCheck}</SubmitButton>
    </ActionForm>
  );
}

export function MapsCheckForm() {
  const t = useT().system.maps;
  return (
    <ActionForm action={testGoogleMaps}>
      <SubmitButton variant="secondary">{t.check}</SubmitButton>
    </ActionForm>
  );
}
