"use client";

import { useState } from "react";
import { ActionForm, SelectField, SubmitButton, TextField, useFormCtx } from "@/components/form";
import { buttonClass } from "@/components/ui";
import type { Role } from "@/lib/roles";
import { fmt } from "@/i18n";
import { useT } from "@/i18n/client";
import { createInvitation, createUser, deleteUser, editUser, handOverGlobalAdmin, resetUserPassword, resetUserTwoFactor, saveStaffPhone, setAccountLimits, setExecutiveGrant, updateUserRole } from "../actions";

type Words = ReturnType<typeof useT>;
const options = (t: Words, roles: Role[]) => roles.map((r) => ({ value: r, label: t.roles[r] }));
const hint = (t: Words, roles: Role[]) => roles.map((r) => `${t.roles[r]}: ${t.users.roleHints[r]}`).join(" ");

/** `roles`: the roles the signed-in administrator may give. */
export function CreateUserForm({ roles }: { roles: Role[] }) {
  const t = useT();
  const f = t.users.form;
  return (
    <ActionForm action={createUser}>
      <TextField label={f.fullName} name="name" required autoComplete="off" />
      <TextField label={f.email} name="email" type="email" required autoComplete="off" />
      <SelectField label={t.users.role} name="role" defaultValue="pa" options={options(t, roles)} hint={hint(t, roles)} />
      <TextField label={f.tempPassword} name="password" type="password" required minLength={12} autoComplete="new-password" hint={f.tempPasswordHint} />
      <SubmitButton>{f.createAccount}</SubmitButton>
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
        <SelectField label={t.users.role} name="role" defaultValue={role} options={options(t, roles)} hint={t.users.roleHint} />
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
  const t = useT();
  return (
    <ActionForm action={updateUserRole}>
      <input type="hidden" name="userId" value={userId} />
      <SelectField label={t.users.role} name="role" defaultValue={role} options={options(t, roles)} hint={t.users.form.roleSignOut} />
      <SubmitButton variant="secondary">{t.users.form.saveRole}</SubmitButton>
    </ActionForm>
  );
}

export function ResetPasswordForm({ userId }: { userId: string }) {
  const f = useT().users.form;
  return (
    <ActionForm action={resetUserPassword}>
      <input type="hidden" name="userId" value={userId} />
      <TextField label={f.newPassword} name="newPassword" type="password" required minLength={12} autoComplete="new-password" />
      <SubmitButton variant="secondary">{f.setPassword}</SubmitButton>
    </ActionForm>
  );
}

function InviteLink() {
  const f = useT().users.form;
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
        {copied ? f.copied : f.copyLink}
      </button>
    </div>
  );
}

/** Invite by one-time link: the person chooses their own password. */
export function InviteForm({ roles }: { roles: Role[] }) {
  const t = useT();
  const f = t.users.form;
  return (
    <ActionForm action={createInvitation} resetOnSuccess>
      <InviteLink />
      <TextField label={f.fullName} name="name" required autoComplete="off" />
      <TextField label={f.email} name="email" type="email" required autoComplete="off" />
      <SelectField label={t.users.role} name="role" defaultValue="pa" options={options(t, roles)} hint={f.inviteRoleHint} />
      <SubmitButton>{f.createInvite}</SubmitButton>
    </ActionForm>
  );
}

/** Lost phone: the administrator confirms with their own password before the reset. */
export function ResetTwoFactorForm({ userId }: { userId: string }) {
  const f = useT().users.form;
  return (
    <ActionForm action={resetUserTwoFactor}>
      <input type="hidden" name="userId" value={userId} />
      <p className="text-sm text-muted">{f.resetTwoStepNote}</p>
      <TextField label={f.yourPassword} name="adminPassword" type="password" required autoComplete="current-password" />
      <SubmitButton variant="secondary">{f.resetTwoStep}</SubmitButton>
    </ActionForm>
  );
}

export function StaffPhoneForm({ userId, phone }: { userId: string; phone: string }) {
  const t = useT();
  return (
    <ActionForm action={saveStaffPhone}>
      <input type="hidden" name="userId" value={userId} />
      <TextField label={t.users.phone} name="phone" type="tel" defaultValue={phone} autoComplete="off" hint={t.users.form.phoneHint} />
      <SubmitButton variant="secondary">{t.users.form.savePhone}</SubmitButton>
    </ActionForm>
  );
}

/** Delete for good: the administrator confirms with their own password. */
export function DeleteUserForm({ userId, name }: { userId: string; name: string }) {
  const f = useT().users.form;
  return (
    <ActionForm action={deleteUser}>
      <input type="hidden" name="userId" value={userId} />
      <p className="text-sm text-muted">{fmt(f.deleteNote, { name })}</p>
      <TextField label={f.yourPassword} name="adminPassword" type="password" required autoComplete="current-password" />
      <SubmitButton variant="danger">{fmt(f.deleteButton, { name })}</SubmitButton>
    </ActionForm>
  );
}

/** Global Administrator: give the role to this person (there is only one Global Administrator). */
export function HandOverForm({ userId, name }: { userId: string; name: string }) {
  const f = useT().users.form;
  return (
    <ActionForm action={handOverGlobalAdmin}>
      <input type="hidden" name="userId" value={userId} />
      <p className="text-sm text-muted">{fmt(f.handOverNote, { name })}</p>
      <TextField label={f.yourPassword} name="adminPassword" type="password" required autoComplete="current-password" />
      <SubmitButton variant="danger">{fmt(f.handOverButton, { name })}</SubmitButton>
    </ActionForm>
  );
}

/** Global Administrator: how many accounts an Admin (Lead PA) may create and delete in total. */
export function LimitsForm({ userId, createLimit, deleteLimit }: { userId: string; createLimit: number | null; deleteLimit: number | null }) {
  const f = useT().users.form;
  return (
    <ActionForm action={setAccountLimits}>
      <input type="hidden" name="userId" value={userId} />
      <div className="grid grid-cols-2 gap-4">
        <TextField label={f.mayCreate} name="createLimit" inputMode="numeric" defaultValue={createLimit?.toString() ?? ""} placeholder={f.noLimit} hint={f.mayCreateHint} />
        <TextField label={f.mayDelete} name="deleteLimit" inputMode="numeric" defaultValue={deleteLimit?.toString() ?? ""} placeholder={f.noLimit} hint={f.mayDeleteHint} />
      </div>
      <SubmitButton variant="secondary">{f.saveLimits}</SubmitButton>
    </ActionForm>
  );
}

/** Global Administrator: allow an Admin or PA to add and edit executive profiles. */
export function ExecutiveGrantForm({ userId, allowed }: { userId: string; allowed: boolean }) {
  const f = useT().users.form;
  return (
    <ActionForm action={setExecutiveGrant}>
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="allowed" value={allowed ? "false" : "true"} />
      <p className="text-sm text-muted">
        {allowed ? f.grantOn : f.grantOff}
      </p>
      <SubmitButton variant={allowed ? "secondary" : "primary"}>{allowed ? f.grantRemove : f.grantGive}</SubmitButton>
    </ActionForm>
  );
}
