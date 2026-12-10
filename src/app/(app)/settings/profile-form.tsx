"use client";

import { ActionForm, SubmitButton, TextField } from "@/components/form";
import { updateProfile } from "./actions";

export function ProfileForm({ name, email }: { name: string; email: string }) {
  return (
    <ActionForm action={updateProfile}>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" name="name" required defaultValue={name} autoComplete="name" />
        <TextField label="Email" name="emailDisplay" defaultValue={email} disabled hint="Ask an administrator to change your email." />
      </div>
      <SubmitButton variant="secondary">Save profile</SubmitButton>
    </ActionForm>
  );
}
