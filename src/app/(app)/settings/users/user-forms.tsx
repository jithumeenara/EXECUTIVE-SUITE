"use client";

import { useState } from "react";
import { ActionForm, SelectField, SubmitButton, TextField, useFormCtx } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { ROLE_HINTS, ROLE_LABELS, type Role } from "@/lib/permissions";
import { useT } from "@/i18n/client";
import { createInvitation, createUser, deleteUser, editUser, handOverGlobalAdmin, resetUserPassword, resetUserTwoFactor, saveStaffPhone, setAccountLimits, setExecutiveGrant, updateUserRole } from "../actions";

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

/**
 * Edit popup on Users and roles: name, phone and (when this administrator may give it) the role.
 * `roles` empty: the role is shown but cannot be changed here.
 */
export function EditUserForm({
  userId,
  name,
  phone,
  categoryId,
  categories,
  role,
  roles,
}: {
  userId: string;
  name: string;
  phone: string;
  categoryId: string;
  categories: { value: string; label: string }[];
  role: Role;
  roles: Role[];
}) {
  const t = useT();
  const canRole = roles.includes(role);
  return (
    <ActionForm action={editUser}>
      <input type="hidden" name="userId" value={userId} />
      {/* What this form showed: the server writes only what was changed here. */}
      <input type="hidden" name="nameWas" value={name} />
      <input type="hidden" name="phoneWas" value={phone} />
      <input type="hidden" name="categoryWas" value={categoryId} />
      {canRole && <input type="hidden" name="roleWas" value={role} />}
      <TextField label={t.staff.name} name="name" defaultValue={name} required autoComplete="off" />
      <TextField label={t.users.phone} name="phone" type="tel" defaultValue={phone} autoComplete="off" hint={t.users.phoneHint} />
      <SelectField label={t.staff.category} name="categoryId" defaultValue={categoryId} options={categories} placeholder="—" hint={t.users.categoryHint} />
      {canRole ? (
        <SelectField label={t.users.role} name="role" defaultValue={role} options={options(roles)} hint={t.users.roleHint} />
      ) : (
        <p className="text-sm text-muted">
          {t.users.role}: <span className="font-semibold text-ink">{t.roles[role]}</span>
        </p>
      )}
      <SubmitButton>{t.common.save}</SubmitButton>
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

/** Delete for good: the administrator confirms with their own password. */
export function DeleteUserForm({ userId, name }: { userId: string; name: string }) {
  return (
    <ActionForm action={deleteUser}>
      <input type="hidden" name="userId" value={userId} />
      <p className="text-sm text-muted">
        {name} can no longer sign in and disappears from every list; the email can be used again. Their phone, photo, Telegram link and PA assignments are removed, and open tasks become unassigned. The name stays in the history and the audit log.
      </p>
      <TextField label="Your password (to confirm)" name="adminPassword" type="password" required autoComplete="current-password" />
      <SubmitButton variant="danger">Delete {name}</SubmitButton>
    </ActionForm>
  );
}

/** Global Administrator: give the role to this person (there is only one Global Administrator). */
export function HandOverForm({ userId, name }: { userId: string; name: string }) {
  return (
    <ActionForm action={handOverGlobalAdmin}>
      <input type="hidden" name="userId" value={userId} />
      <p className="text-sm text-muted">
        There is only one Global Administrator. {name} becomes the Global Administrator and you become Admin (Lead PA). You are both signed out and sign in again with the new role.
      </p>
      <TextField label="Your password (to confirm)" name="adminPassword" type="password" required autoComplete="current-password" />
      <SubmitButton variant="danger">Make {name} Global Administrator</SubmitButton>
    </ActionForm>
  );
}

/** Global Administrator: how many accounts an Admin (Lead PA) may create and delete in total. */
export function LimitsForm({ userId, createLimit, deleteLimit }: { userId: string; createLimit: number | null; deleteLimit: number | null }) {
  return (
    <ActionForm action={setAccountLimits}>
      <input type="hidden" name="userId" value={userId} />
      <div className="grid grid-cols-2 gap-4">
        <TextField label="May create" name="createLimit" inputMode="numeric" defaultValue={createLimit?.toString() ?? ""} placeholder="No limit" hint="Accounts and invitations, in total" />
        <TextField label="May delete" name="deleteLimit" inputMode="numeric" defaultValue={deleteLimit?.toString() ?? ""} placeholder="No limit" hint="Accounts, in total" />
      </div>
      <SubmitButton variant="secondary">Save limits</SubmitButton>
    </ActionForm>
  );
}

/** Global Administrator: allow an Admin or PA to add and edit executive profiles. */
export function ExecutiveGrantForm({ userId, allowed }: { userId: string; allowed: boolean }) {
  return (
    <ActionForm action={setExecutiveGrant}>
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="allowed" value={allowed ? "false" : "true"} />
      <p className="text-sm text-muted">
        {allowed ? "Allowed: can add executives and change their name, designation, phone, travel buffer and linked login." : "Not allowed. Executive details can be changed by a Global Administrator and the people they allow."}
      </p>
      <SubmitButton variant={allowed ? "secondary" : "primary"}>{allowed ? "Remove permission" : "Allow editing executive details"}</SubmitButton>
    </ActionForm>
  );
}
