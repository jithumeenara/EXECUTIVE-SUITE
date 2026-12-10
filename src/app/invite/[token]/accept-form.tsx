"use client";

import { ActionForm, SubmitButton, TextField } from "@/components/form";
import { acceptInvitation } from "./actions";

export function AcceptForm({ token }: { token: string }) {
  return (
    <ActionForm action={acceptInvitation}>
      <input type="hidden" name="token" value={token} />
      <TextField label="Choose a password" name="password" type="password" required minLength={12} autoComplete="new-password" hint="At least 12 characters. Passwords found in data breaches are refused." />
      <TextField label="Repeat password" name="confirm" type="password" required minLength={12} autoComplete="new-password" />
      <SubmitButton className="w-full">Create my account</SubmitButton>
    </ActionForm>
  );
}
