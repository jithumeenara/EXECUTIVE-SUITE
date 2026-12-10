"use client";

import { ActionForm, SubmitButton, TextField } from "@/components/form";
import { updateProfile } from "./actions";

export function ProfileForm({ name, email, phone }: { name: string; email: string; phone: string }) {
  return (
    <ActionForm action={updateProfile}>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" name="name" required defaultValue={name} autoComplete="name" />
        <TextField label="Email" name="emailDisplay" defaultValue={email} disabled hint="Ask an administrator to change your email." />
        <TextField label="Phone" name="phone" type="tel" defaultValue={phone} autoComplete="tel" hint="Stored encrypted. Shown to the executive you work for and their PAs." />
      </div>
      <SubmitButton variant="secondary">Save profile</SubmitButton>
    </ActionForm>
  );
}
