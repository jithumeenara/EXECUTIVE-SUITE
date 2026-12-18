"use client";

import { ActionForm, SubmitButton, TextField, useFormCtx } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { useT } from "@/i18n/client";
import { confirmTelegramRequest, createTelegramLink, sendTelegramTest } from "./actions";

function LinkResult() {
  const t = useT().account.telegram;
  const { state } = useFormCtx();
  const link = state.data?.link;
  if (!link) return null;
  return (
    <a href={link} target="_blank" rel="noreferrer" className={buttonClass("primary")}>
      {t.openTelegram}
    </a>
  );
}

/** Creates a one-time link (valid 10 minutes) and shows it as a button. */
export function TelegramLinkForm() {
  const t = useT().account.telegram;
  return (
    <ActionForm action={createTelegramLink}>
      <TextField label={t.password} name="password" type="password" autoComplete="current-password" required maxLength={128} hint={t.passwordHint} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="secondary">{t.linkButton}</SubmitButton>
        <LinkResult />
      </div>
    </ActionForm>
  );
}

/** Sends a test message to the linked chat. */
export function TelegramTestForm() {
  const t = useT().account.telegram;
  return (
    <ActionForm action={sendTelegramTest}>
      <SubmitButton variant="secondary">{t.sendTest}</SubmitButton>
    </ActionForm>
  );
}

/** Confirms a chat that shared this person's phone number with the bot. */
export function TelegramRequestForm() {
  const t = useT().account.telegram;
  return (
    <ActionForm action={confirmTelegramRequest}>
      <TextField label={t.password} name="password" type="password" autoComplete="current-password" required maxLength={128} />
      <SubmitButton>{t.confirmLink}</SubmitButton>
    </ActionForm>
  );
}
