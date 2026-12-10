import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { staffContacts } from "@/server/staff";
import { ChevronRight } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { ROLE_LABELS, ROLES, USER_MANAGERS, assignableRoles, canManageAccount, type Role } from "@/lib/permissions";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { revokeInvitation } from "../actions";
import { formatDate } from "@/lib/time";
import { CreateUserForm, InviteForm } from "./user-forms";

export const metadata: Metadata = { title: "Users and roles" };

export default async function UsersPage() {
  const me = await requireUser(USER_MANAGERS);
  const rank = (r: string | null) => (ROLES as readonly string[]).indexOf(r ?? "");
  const [allUsers, invites] = await Promise.all([
    prisma.user.findMany({ orderBy: { name: "asc" } }),
    prisma.invitation.findMany({ where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, include: { createdBy: { select: { name: true } } } }),
  ]);
  const users = allUsers.sort((a, b) => rank(a.role) - rank(b.role));
  const contacts = await staffContacts(users.map((u) => u.id));
  return (
    <>
      <PageHeader title="Users and roles" description={me.role === "superadmin" ? "Create and manage every account. There is no public sign-up." : "You can create and manage PA and Executive accounts. There is no public sign-up."} back={{ href: "/settings", label: "Settings" }} />
      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Accounts" description={`${users.length} total`} />
          <CardBody>
            <ul className="divide-y divide-line">
              {users.map((u) => (
                <li key={u.id}>
                  <Link href={`/settings/users/${u.id}`} className="flex items-center gap-3 py-3 hover:bg-canvas">
                    <Avatar userId={u.id} name={u.name} photoVersion={contacts.get(u.id)?.photoVersion} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{u.name}</p>
                      <p className="truncate text-sm text-muted">{u.email}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center">
                      {u.banned && <Badge tone="danger">Blocked</Badge>}
                      {!u.twoFactorEnabled && u.role !== "executive" && <Badge tone="warning">No 2FA</Badge>}
                      <Badge tone={u.role === "superadmin" || u.role === "admin" ? "brand" : "neutral"}>{ROLE_LABELS[(u.role ?? "pa") as Role] ?? u.role}</Badge>
                    </div>
                    <ChevronRight className="hidden size-5 text-muted sm:block" aria-hidden="true" />
                  </Link>
                  <p className="-mt-2 pb-2 text-xs text-muted">Since {formatDate(u.createdAt)}</p>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader title="Invite someone" description="Recommended: they choose their own password from a one-time link." />
            <CardBody>
              <InviteForm roles={assignableRoles(me.role)} />
            </CardBody>
          </Card>
          {invites.length > 0 && (
            <Card>
              <CardHeader title="Waiting to accept" description={`${invites.length} open invitation${invites.length === 1 ? "" : "s"}`} />
              <CardBody>
                <ul className="divide-y divide-line">
                  {invites.map((i) => (
                    <li key={i.id} className="flex items-center gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{i.name}</p>
                        <p className="truncate text-sm text-muted">
                          {i.email} · {ROLE_LABELS[(i.role as Role)] ?? i.role} · valid until {formatDate(i.expiresAt)}
                        </p>
                      </div>
                      {canManageAccount(me.role, i.role) && (
                        <form action={revokeInvitation}>
                          <input type="hidden" name="id" value={i.id} />
                          <ConfirmSubmit message={`Cancel the invitation for ${i.name}? The link stops working.`} variant="secondary">
                            Cancel
                          </ConfirmSubmit>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader title="Create account with a temporary password" description="Use when the person cannot open a link. Share the password securely, never by email." />
            <CardBody>
              <CreateUserForm roles={assignableRoles(me.role)} />
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
