"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { useT } from "@/i18n/client";
import type { FormState } from "@/lib/forms";
import type { TgLang } from "@/lib/tg-lang";

/**
 * The language of someone's Telegram messages: Malayalam, English or both. Used in Settings → Telegram
 * (the person's own) and on a staff member's page (set by the office). The server checks who may save.
 */
export function TelegramLanguageForm({
  action,
  value,
  staff,
  hidden,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  value: TgLang;
  /** On a staff member's page: the words say "this person". */
  staff?: boolean;
  hidden?: Record<string, string>;
}) {
  const t = useT().account.telegram;
  const options: { value: TgLang; label: string }[] = [
    { value: "ml", label: t.langMl },
    { value: "en", label: t.langEn },
    { value: "both", label: t.langBoth },
  ];
  return (
    <ActionForm action={action} className="space-y-3">
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <fieldset className="space-y-1">
        <legend className="text-sm font-semibold">{t.langTitle}</legend>
        <p className="pb-1 text-sm text-muted">{staff ? t.staffLangDesc : t.langDesc}</p>
        {options.map((o) => (
          <label key={o.value} className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <input type="radio" name="language" value={o.value} defaultChecked={value === o.value} className="size-5 shrink-0 accent-fill" />
            <span lang={o.value === "ml" ? "ml" : undefined}>{o.label}</span>
          </label>
        ))}
      </fieldset>
      <SubmitButton variant="secondary">{t.langSave}</SubmitButton>
    </ActionForm>
  );
}
