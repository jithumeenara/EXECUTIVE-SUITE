"use client";

import { ActionForm, SubmitButton, useFormCtx } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { createTelegramLink } from "./actions";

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
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="secondary">Link Telegram</SubmitButton>
        <LinkResult />
      </div>
    </ActionForm>
  );
}
