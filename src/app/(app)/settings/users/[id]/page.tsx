import { LockForm } from "@/components/form";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert, Badge, Card, CardBody, CardHeader, Detail, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { USER_MANAGERS, assignableRoles, canManageAccount, type Role } from "@/lib/permissions";
import { loginLabel } from "@/lib/login-name";
import { formatTime } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate } from "@/i18n/dates";
import { adminUnlinkTelegram, setUserBlocked } from "../../actions";
import { DeleteUserForm, ExecutiveGrantForm, HandOverForm, LimitsForm, ResetPasswordForm, ResetTwoFactorForm, RoleForm, StaffPhoneForm } from "../user-forms";
import { limitUse, remaining } from "@/server/accounts";
import { StaffPhotoForm } from "../../staff-photo-form";
import { Avatar } from "@/components/avatar";
import { DialogButton } from "@/components/dialog";
import { Crown, Trash2 } from "lucide-react";
import { NO_CONTACT, staffContacts } from "@/server/staff";
import { isGlobalAdmin, seesGlobalAdmin } from "@/lib/hidden-admin";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).admin.user.title };
}

export default async function UserPage({ params }: PageProps<"/settings/users/[id]">) {
  const [me, dict, locale] = await Promise.all([requireUser(USER_MANAGERS), getDictionary(), getLocale()]);
  const t = dict.admin.user;
  const dt = (d: Date) => `${shortDate(d, locale)}, ${formatTime(d)}`;
  const { id } = await params;
  const u = await prisma.user.findUnique({
    where: { id },
    include: { sessions: { orderBy: { updatedAt: "desc" }, take: 5 }, executiveProfile: true, telegramLink: { select: { username: true, linkedAt: true } }, grants: { select: { kind: true } }, staffMember: { select: { id: true } } },
  });
  // The Global Administrator's account does not exist for anybody else.
  if (!u || u.deletedAt || (isGlobalAdmin(u.role) && !seesGlobalAdmin(me.role))) notFound();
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
      <PageHeader title={u.name} description={loginLabel(u.email)} back={{ href: "/settings/users", label: t.back }} />
      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader title={t.account} action={u.banned ? <Badge tone="danger">{t.blocked}</Badge> : <Badge tone="success">{t.active}</Badge>} />
          <CardBody>
            <dl>
              {!editable && (
                <div className="mb-3 flex items-center gap-3">
                  <Avatar userId={u.id} name={u.name} photoVersion={contact.photoVersion} size="lg" />
                </div>
              )}
              <Detail label={t.role}>{dict.roles[(u.role ?? "pa") as Role] ?? u.role}</Detail>
              <Detail label={t.phone}>{contact.phone ? <a href={`tel:${contact.phone.replace(/\s/g, "")}`} className="hover:underline">{contact.phone}</a> : t.notGiven}</Detail>
              <Detail label={t.twoStep}>{u.twoFactorEnabled ? t.on : t.off}</Detail>
              <Detail label={t.telegram}>
                {u.telegramLink ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span>
                      {fmt(t.linkedOn, { linked: `${t.linked}${u.telegramLink.username ? ` (@${u.telegramLink.username})` : ""}`, when: dt(u.telegramLink.linkedAt) })}
                    </span>
                    {editable && (
                      <LockForm action={adminUnlinkTelegram}>
                        <input type="hidden" name="userId" value={u.id} />
                        <ConfirmSubmit message={t.confirmUnlink} variant="secondary">
                          {t.unlink}
                        </ConfirmSubmit>
                      </LockForm>
                    )}
                  </span>
                ) : (
                  t.notLinked
                )}
              </Detail>
              {u.executiveProfile && <Detail label={t.executiveProfile}>{u.executiveProfile.name}</Detail>}
              <Detail label={t.recent}>
                {u.sessions.length === 0 ? (
                  t.none
                ) : (
                  <ul className="space-y-1 text-sm font-normal">
                    {u.sessions.map((s) => (
                      <li key={s.id}>
                        {dt(s.updatedAt)} · {s.ipAddress ?? t.unknownIp}
                      </li>
                    ))}
                  </ul>
                )}
              </Detail>
            </dl>
            {self && (
              <div className="mt-3">
                <Alert tone="info">
                  {t.self1}
                  <Link href="/settings/profile" className="font-semibold underline">
                    {t.selfProfile}
                  </Link>
                  {t.self2}
                  <Link href="/settings/security" className="font-semibold underline">
                    {t.selfSecurity}
                  </Link>
                  {t.self3}
                </Alert>
              </div>
            )}
            {!self && !editable && (
              <div className="mt-3">
                <Alert tone="info">{t.onlyGlobal}</Alert>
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
                  <ConfirmSubmit message={u.banned ? t.confirmUnblock : t.confirmBlock} variant={u.banned ? "secondary" : "danger"}>
                    {u.banned ? t.unblock : t.block}
                  </ConfirmSubmit>
                </LockForm>
                {canDelete ? (
                  <DialogButton label={t.deleteAccount} title={fmt(t.deleteTitle, { name: u.name })} description={t.cannotUndo} icon={<Trash2 className="size-4" aria-hidden="true" />} variant="danger" size="sm">
                    <DeleteUserForm userId={u.id} name={u.name} />
                  </DialogButton>
                ) : (
                  <p className="basis-full text-sm text-muted">{t.deletionsUsed}</p>
                )}
              </div>
            )}
            {editable && globalAdmin && !u.banned && !u.staffMember && (u.role === "admin" || u.role === "pa") && (
              <div className="mt-4 border-t border-line pt-4">
                <DialogButton label={t.handOver} title={fmt(t.handOverTitle, { name: u.name })} description={t.handOverDesc} icon={<Crown className="size-4" aria-hidden="true" />} variant="secondary" size="sm">
                  <HandOverForm userId={u.id} name={u.name} />
                </DialogButton>
              </div>
            )}
          </CardBody>
        </Card>
        {editable && (
        <div className="space-y-5">
          <Card>
            <CardHeader title={u.staffMember ? t.photo : t.photoAndPhone} />
            <CardBody>
              <div className="space-y-5">
                <StaffPhotoForm userId={u.id} name={u.name} photoVersion={contact.photoVersion} own={false} />
                {!u.staffMember && <StaffPhoneForm userId={u.id} phone={contact.phone ?? ""} />}
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={u.staffMember ? t.staff : t.role} />
            <CardBody>
              {u.staffMember ? (
                <p className="text-sm text-muted">
                  {t.staffNote1}
                  <Link href={`/settings/staff/${u.staffMember.id}`} className="font-semibold text-brand-700 hover:underline">
                    {t.staffLink}
                  </Link>
                  {t.staffNote2}
                </p>
              ) : (
                <RoleForm userId={u.id} role={u.role ?? "pa"} roles={assignableRoles(me.role)} />
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t.resetPassword} description={t.resetPasswordDesc} />
            <CardBody>
              <ResetPasswordForm userId={u.id} />
            </CardBody>
          </Card>
          {globalAdmin && (u.role === "admin" || u.role === "pa") && (
            <Card>
              <CardHeader title={t.executiveDetails} description={t.executiveDetailsDesc} />
              <CardBody>
                <ExecutiveGrantForm userId={u.id} allowed={editsExecutives} />
              </CardBody>
            </Card>
          )}
          {limits && (
            <Card>
              <CardHeader
                title={t.limits}
                description={fmt(t.limitsUsed, { created: limits.created, createOf: limits.createLimit !== null ? fmt(t.limitOf, { n: limits.createLimit }) : "", deleted: limits.deleted, deleteOf: limits.deleteLimit !== null ? fmt(t.limitOf, { n: limits.deleteLimit }) : "" })}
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
