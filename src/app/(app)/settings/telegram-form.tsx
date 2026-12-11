"use client";

import { ActionForm, SubmitButton, TextField, useFormCtx } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { confirmTelegramRequest, createTelegramLink, sendTelegramTest } from "./actions";

function LinkResult() {
  const { state } = useFormCtx();
  const link = state.data?.link;
  if (!link) return null;
  return (
    <a href={link} target="_blank" rel="noreferrer" className={buttonClass("primary")}>
      Open Telegram
    </a>
  );
}

/** Creates a one-time link (valid 10 minutes) and shows it as a button. */
export function TelegramLinkForm() {
  return (
    <ActionForm action={createTelegramLink}>
      <TextField label="Your password" name="password" type="password" autoComplete="current-password" required maxLength={128} hint="Asked again so that nobody else can link a chat to your account." />
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="secondary">Link Telegram</SubmitButton>
        <LinkResult />
      </div>
    </ActionForm>
  );
}

/** Sends a test message to the linked chat. */
export function TelegramTestForm() {
  return (
    <ActionForm action={sendTelegramTest}>
      <SubmitButton variant="secondary">Send a test message</SubmitButton>
    </ActionForm>
  );
}

/** Confirms a chat that shared this person's phone number with the bot. */
export function TelegramRequestForm() {
  return (
    <ActionForm action={confirmTelegramRequest}>
      <TextField label="Your password" name="password" type="password" autoComplete="current-password" required maxLength={128} />
      <SubmitButton>Confirm and link</SubmitButton>
    </ActionForm>
  );
}
