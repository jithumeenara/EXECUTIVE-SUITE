import { LockForm } from "@/components/form";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert, Badge, Card, CardBody, CardHeader, Detail, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { ROLE_LABELS, USER_MANAGERS, assignableRoles, canManageAccount, type Role } from "@/lib/permissions";
import { loginLabel } from "@/lib/login-name";
import { formatDateTime } from "@/lib/time";
import { adminUnlinkTelegram, setUserBlocked } from "../../actions";
import { DeleteUserForm, ExecutiveGrantForm, HandOverForm, LimitsForm, ResetPasswordForm, ResetTwoFactorForm, RoleForm, StaffPhoneForm } from "../user-forms";
import { limitUse, remaining } from "@/server/accounts";
import { StaffPhotoForm } from "../../staff-photo-form";
import { Avatar } from "@/components/avatar";
import { DialogButton } from "@/components/dialog";
import { Crown, Trash2 } from "lucide-react";
import { NO_CONTACT, staffContacts } from "@/server/staff";

export const metadata: Metadata = { title: "User" };

export default async function UserPage({ params }: PageProps<"/settings/users/[id]">) {
  const me = await requireUser(USER_MANAGERS);
  const { id } = await params;
  const u = await prisma.user.findUnique({
    where: { id },
    include: { sessions: { orderBy: { updatedAt: "desc" }, take: 5 }, executiveProfile: true, telegramLink: { select: { username: true, linkedAt: true } }, grants: { select: { kind: true } }, staffMember: { select: { id: true } } },
  });
  if (!u || u.deletedAt) notFound();
  const self = u.id === me.id;
  const editable = !self && canManageAccount(me.role, u.role);
  const contact = (await staffContacts([u.id])).get(u.id) ?? NO_CONTACT;
  const globalAdmin = me.role === "superadmin";
  const limits = globalAdmin && u.role === "admin" ? await limitUse(u.id) : null;
  const myLimits = me.role === "admin" ? await limitUse(me.id) : null;
  const canDelete = editable && (!myLimits || remaining(myLimits.deleteLimit, myLimits.deleted) !== 0);
  const editsExecutives = u.grants.some((g) => g.kind === "EDIT_EXECUTIVES");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={u.name} description={loginLabel(u.email)} back={{ href: "/settings/users", label: "Users" }} />
      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader title="Account" action={u.banned ? <Badge tone="danger">Blocked</Badge> : <Badge tone="success">Active</Badge>} />
          <CardBody>
            <dl>
              {!editable && (
                <div className="mb-3 flex items-center gap-3">
                  <Avatar userId={u.id} name={u.name} photoVersion={contact.photoVersion} size="lg" />
                </div>
              )}
              <Detail label="Role">{ROLE_LABELS[(u.role ?? "pa") as Role] ?? u.role}</Detail>
              <Detail label="Phone">{contact.phone ? <a href={`tel:${contact.phone.replace(/\s/g, "")}`} className="hover:underline">{contact.phone}</a> : "Not given"}</Detail>
              <Detail label="Two-step verification">{u.twoFactorEnabled ? "On" : "Off"}</Detail>
              <Detail label="Telegram">
                {u.telegramLink ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span>
                      Linked{u.telegramLink.username ? ` (@${u.telegramLink.username})` : ""} on {formatDateTime(u.telegramLink.linkedAt)}
                    </span>
                    {editable && (
                      <LockForm action={adminUnlinkTelegram}>
                        <input type="hidden" name="userId" value={u.id} />
                        <ConfirmSubmit message="Unlink this person's Telegram chat? They stop getting alerts there until they link it again." variant="secondary">
                          Unlink Telegram
                        </ConfirmSubmit>
                      </LockForm>
                    )}
                  </span>
                ) : (
                  "Not linked"
                )}
              </Detail>
              {u.executiveProfile && <Detail label="Linked executive profile">{u.executiveProfile.name}</Detail>}
              <Detail label="Recent sign-ins">
                {u.sessions.length === 0 ? (
                  "None"
                ) : (
                  <ul className="space-y-1 text-sm font-normal">
                    {u.sessions.map((s) => (
                      <li key={s.id}>
                        {formatDateTime(s.updatedAt)} · {s.ipAddress ?? "unknown IP"}
                      </li>
                    ))}
                  </ul>
                )}
              </Detail>
            </dl>
            {self && (
              <div className="mt-3">
                <Alert tone="info">
                  This is your account. Change your name and photo in{" "}
                  <Link href="/settings/profile" className="font-semibold underline">
                    Profile
                  </Link>
                  , and your password and two-step verification in{" "}
                  <Link href="/settings/security" className="font-semibold underline">
                    Sign-in and security
                  </Link>
                  .
                </Alert>
              </div>
            )}
            {!self && !editable && (
              <div className="mt-3">
                <Alert tone="info">Only a Global Administrator can change this account.</Alert>
              </div>
            )}
            {editable && u.twoFactorEnabled && (
              <div className="mt-4 border-t border-line pt-4">
                <ResetTwoFactorForm userId={u.id} />
              </div>
            )}
            {editable && (
              <div className="mt-3 flex flex-wrap items-start gap-2">
                <LockForm action={setUserBlocked}>
                  <input type="hidden" name="userId" value={u.id} />
                  <input type="hidden" name="blocked" value={u.banned ? "false" : "true"} />
                  <ConfirmSubmit message={u.banned ? "Unblock this account?" : "Block this account? They will be signed out immediately."} variant={u.banned ? "secondary" : "danger"}>
                    {u.banned ? "Unblock account" : "Block account"}
                  </ConfirmSubmit>
                </LockForm>
                {canDelete ? (
                  <DialogButton label="Delete account" title={`Delete ${u.name}?`} description="This cannot be undone." icon={<Trash2 className="size-4" aria-hidden="true" />} variant="danger" size="sm">
                    <DeleteUserForm userId={u.id} name={u.name} />
                  </DialogButton>
                ) : (
                  <p className="basis-full text-sm text-muted">You have used all the deletions you may make. Ask a Global Administrator to raise your limit, or block the account instead.</p>
                )}
              </div>
            )}
            {editable && globalAdmin && !u.banned && !u.staffMember && (u.role === "admin" || u.role === "pa") && (
              <div className="mt-4 border-t border-line pt-4">
                <DialogButton label="Make Global Administrator" title={`Hand over to ${u.name}?`} description="There can be only one Global Administrator." icon={<Crown className="size-4" aria-hidden="true" />} variant="secondary" size="sm">
                  <HandOverForm userId={u.id} name={u.name} />
                </DialogButton>
              </div>
            )}
          </CardBody>
        </Card>
        {editable && (
        <div className="space-y-5">
          <Card>
            <CardHeader title={u.staffMember ? "Photo" : "Photo and phone"} />
            <CardBody>
              <div className="space-y-5">
                <StaffPhotoForm userId={u.id} name={u.name} photoVersion={contact.photoVersion} own={false} />
                {!u.staffMember && <StaffPhoneForm userId={u.id} phone={contact.phone ?? ""} />}
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={u.staffMember ? "Staff" : "Role"} />
            <CardBody>
              {u.staffMember ? (
                <p className="text-sm text-muted">
                  Name, phone and what this login may see are set in{" "}
                  <Link href={`/settings/staff/${u.staffMember.id}`} className="font-semibold text-brand-700 hover:underline">
                    Settings → Staff
                  </Link>
                  .
                </p>
              ) : (
                <RoleForm userId={u.id} role={u.role ?? "pa"} roles={assignableRoles(me.role)} />
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Reset password" description="Signs the user out on every device." />
            <CardBody>
              <ResetPasswordForm userId={u.id} />
            </CardBody>
          </Card>
          {globalAdmin && (u.role === "admin" || u.role === "pa") && (
            <Card>
              <CardHeader title="Executive details" description="Who may add executives and change their profile" />
              <CardBody>
                <ExecutiveGrantForm userId={u.id} allowed={editsExecutives} />
              </CardBody>
            </Card>
          )}
          {limits && (
            <Card>
              <CardHeader
                title="Account limits"
                description={`Used so far: ${limits.created} created${limits.createLimit !== null ? ` of ${limits.createLimit}` : ""}, ${limits.deleted} deleted${limits.deleteLimit !== null ? ` of ${limits.deleteLimit}` : ""}`}
              />
              <CardBody>
                <LimitsForm userId={u.id} createLimit={limits.createLimit} deleteLimit={limits.deleteLimit} />
              </CardBody>
            </Card>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
