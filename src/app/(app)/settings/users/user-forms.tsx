"use client";

import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";
import { ROLE_HINTS, ROLE_LABELS, type Role } from "@/lib/permissions";
import { createUser, resetUserPassword, updateUserRole } from "../actions";

const options = (roles: Role[]) => roles.map((r) => ({ value: r, label: ROLE_LABELS[r] }));
const hint = (roles: Role[]) => roles.map((r) => `${ROLE_LABELS[r]}: ${ROLE_HINTS[r]}`).join(" ");

/** `roles`: the roles the signed-in administrator may give. */
export function CreateUserForm({ roles }: { roles: Role[] }) {
  return (
    <ActionForm action={createUser}>
      <TextField label="Full name" name="name" required autoComplete="off" />
      <TextField label="Email" name="email" type="email" required autoComplete="off" />
      <SelectField label="Role" name="role" defaultValue="pa" options={options(roles)} hint={hint(roles)} />
      <TextField label="Temporary password" name="password" type="password" required minLength={12} autoComplete="new-password" hint="At least 12 characters. Ask them to change it after first sign-in." />
      <SubmitButton>Create account</SubmitButton>
    </ActionForm>
  );
}

export function RoleForm({ userId, role, roles }: { userId: string; role: string; roles: Role[] }) {
  return (
    <ActionForm action={updateUserRole}>
      <input type="hidden" name="userId" value={userId} />
      <SelectField label="Role" name="role" defaultValue={role} options={options(roles)} hint="The user is signed out and gets the new role at next sign-in." />
      <SubmitButton variant="secondary">Save role</SubmitButton>
    </ActionForm>
  );
}

export function ResetPasswordForm({ userId }: { userId: string }) {
  return (
    <ActionForm action={resetUserPassword}>
      <input type="hidden" name="userId" value={userId} />
      <TextField label="New password" name="newPassword" type="password" required minLength={12} autoComplete="new-password" />
      <SubmitButton variant="secondary">Set new password</SubmitButton>
    </ActionForm>
  );
}
