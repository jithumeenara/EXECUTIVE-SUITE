"use client";

import { ActionForm, SubmitButton, TextField } from "@/components/form";
import { useT } from "@/i18n/client";
import { updateProfile } from "./actions";

export function ProfileForm({ name, email, phone }: { name: string; email: string; phone: string }) {
  const t = useT().account.profile;
  return (
    <ActionForm action={updateProfile}>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t.name} name="name" required defaultValue={name} autoComplete="name" />
        <TextField label={t.email} name="emailDisplay" defaultValue={email} disabled hint={t.emailHint} />
        <TextField label={t.phone} name="phone" type="tel" defaultValue={phone} autoComplete="tel" hint={t.phoneHint} />
      </div>
      <SubmitButton variant="secondary">{t.save}</SubmitButton>
    </ActionForm>
  );
}
