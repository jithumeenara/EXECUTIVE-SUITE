"use client";

import { useState } from "react";
import { ActionForm, SelectField, SubmitButton, TextField, useFormCtx } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { ROLE_HINTS, ROLE_LABELS, type Role } from "@/lib/permissions";
import { createInvitation, createUser, resetUserPassword, resetUserTwoFactor, saveStaffPhone, updateUserRole } from "../actions";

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

function InviteLink() {
  const { state } = useFormCtx();
  const [copied, setCopied] = useState(false);
  const link = state.ok ? state.data?.link : undefined;
  if (!link) return null;
  return (
    <div className="space-y-2 rounded-lg border border-line bg-canvas p-3">
      <p className="break-all font-mono text-xs" data-testid="invite-link">
        {link}
      </p>
      <button
        type="button"
        className={buttonClass("secondary", "sm")}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "Copied" : "Copy link"}
      </button>
    </div>
  );
}

/** Invite by one-time link: the person chooses their own password. */
export function InviteForm({ roles }: { roles: Role[] }) {
  return (
    <ActionForm action={createInvitation} resetOnSuccess>
      <InviteLink />
      <TextField label="Full name" name="name" required autoComplete="off" />
      <TextField label="Email" name="email" type="email" required autoComplete="off" />
      <SelectField label="Role" name="role" defaultValue="pa" options={options(roles)} hint="They see this role before they accept." />
      <SubmitButton>Create invitation link</SubmitButton>
    </ActionForm>
  );
}

/** Lost phone: the administrator confirms with their own password before the reset. */
export function ResetTwoFactorForm({ userId }: { userId: string }) {
  return (
    <ActionForm action={resetUserTwoFactor}>
      <input type="hidden" name="userId" value={userId} />
      <p className="text-sm text-muted">Use this only if they lost their phone and backup codes. They are signed out and must set it up again.</p>
      <TextField label="Your password (to confirm)" name="adminPassword" type="password" required autoComplete="current-password" />
      <SubmitButton variant="secondary">Reset two-step verification</SubmitButton>
    </ActionForm>
  );
}

export function StaffPhoneForm({ userId, phone }: { userId: string; phone: string }) {
  return (
    <ActionForm action={saveStaffPhone}>
      <input type="hidden" name="userId" value={userId} />
      <TextField label="Phone" name="phone" type="tel" defaultValue={phone} autoComplete="off" hint="Stored encrypted. Leave empty to remove." />
      <SubmitButton variant="secondary">Save phone</SubmitButton>
    </ActionForm>
  );
}
