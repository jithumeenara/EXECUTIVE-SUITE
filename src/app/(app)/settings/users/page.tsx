import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, KeyRound, Search, Trash2, UserPlus } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { staffContacts } from "@/server/staff";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { DialogButton } from "@/components/dialog";
import { requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { ROLE_LABELS, ROLES, USER_MANAGERS, assignableRoles, canManageAccount, type Role } from "@/lib/permissions";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { revokeInvitation } from "../actions";
import { formatDate } from "@/lib/time";
import { limitUse, remaining } from "@/server/accounts";
import { cn } from "@/components/ui";
import { CreateUserForm, DeleteUserForm, InviteForm } from "./user-forms";

export const metadata: Metadata = { title: "Users and roles" };

const PAGE = 100;

export default async function UsersPage({ searchParams }: PageProps<"/settings/users">) {
  const me = await requireUser(USER_MANAGERS);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const roleFilter = typeof sp.role === "string" && (ROLES as readonly string[]).includes(sp.role) ? (sp.role as Role) : null;
  const deleted = sp.deleted === "1";
  const rank = (r: string | null) => (ROLES as readonly string[]).indexOf(r ?? "");
  const where = {
    deletedAt: null,
    ...(roleFilter ? { role: roleFilter } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }] } : {}),
  };
  const [found, total, counts, invites, limits] = await Promise.all([
    prisma.user.findMany({ where, orderBy: { name: "asc" }, take: PAGE }),
    prisma.user.count({ where }),
    prisma.user.groupBy({ by: ["role"], where: { deletedAt: null }, _count: true }),
    prisma.invitation.findMany({ where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, include: { createdBy: { select: { name: true } } } }),
    me.role === "admin" ? limitUse(me.id) : null,
  ]);
  const users = found.sort((a, b) => rank(a.role) - rank(b.role) || a.name.localeCompare(b.name));
  const contacts = await staffContacts(users.map((u) => u.id));
  const roles = assignableRoles(me.role);
  const canCreate = !limits || remaining(limits.createLimit, limits.created) !== 0;
  const canDeleteAny = !limits || remaining(limits.deleteLimit, limits.deleted) !== 0;
  const countOf = (r: Role | null) => (r ? (counts.find((c) => c.role === r)?._count ?? 0) : counts.reduce((s, c) => s + c._count, 0));
  const filterHref = (r: Role | null) => {
    const p = new URLSearchParams();
    if (r) p.set("role", r);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `/settings/users?${s}` : "/settings/users";
  };

  return (
    <>
      <PageHeader
        title="Users and roles"
        description={me.role === "superadmin" ? "Every account. There is no public sign-up." : "PA and Executive accounts. There is no public sign-up."}
        back={{ href: "/settings", label: "Settings" }}
        actions={
          // Always rendered: when the last allowed invitation is made, the popup must stay open to show its link.
          <>
            <DialogButton label="Invite" title="Invite someone" description="Recommended: they choose their own password from a one-time link." icon={<UserPlus className="size-4" aria-hidden="true" />} size="sm" className="sm:h-11 sm:px-4">
              {!canCreate && <LimitReached />}
              <InviteForm roles={roles} />
            </DialogButton>
            <DialogButton
              label="Add user"
              title="Add a user with a temporary password"
              description="Use when the person cannot open a link. Share the password securely, never by email."
              icon={<KeyRound className="size-4" aria-hidden="true" />}
              variant="secondary"
              size="sm"
              className="sm:h-11 sm:px-4"
            >
              {!canCreate && <LimitReached />}
              <CreateUserForm roles={roles} />
            </DialogButton>
          </>
        }
      />

      {deleted && (
        <div className="mb-4">
          <Alert tone="success">The account was deleted. Their name stays in the history.</Alert>
        </div>
      )}
      {limits && (limits.createLimit !== null || limits.deleteLimit !== null) && (
        <div className="mb-4">
          <Alert tone={canCreate ? "info" : "warning"} title="Your limits">
            {limits.createLimit !== null && (
              <span className="block">
                Create: {limits.created} of {limits.createLimit} used{canCreate ? ` (${remaining(limits.createLimit, limits.created)} left)` : ". Ask a Global Administrator to raise it."}
              </span>
            )}
            {limits.deleteLimit !== null && (
              <span className="block">
                Delete: {limits.deleted} of {limits.deleteLimit} used
              </span>
            )}
          </Alert>
        </div>
      )}

      <form role="search" className="mb-3 flex gap-2" action="/settings/users">
        {roleFilter && <input type="hidden" name="role" value={roleFilter} />}
        <label htmlFor="user-search" className="sr-only">
          Search users
        </label>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input id="user-search" name="q" type="search" defaultValue={q} placeholder="Search by name or email" className="block h-11 w-full rounded-lg border border-line-strong bg-surface pl-9 pr-3 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100" />
        </div>
      </form>
      <nav aria-label="Filter by role" className="-mx-4 mb-4 overflow-x-auto px-4">
        <ul className="flex gap-2 whitespace-nowrap">
          {[null, ...ROLES].map((r) => (
            <li key={r ?? "all"}>
              <Link
                href={filterHref(r)}
                aria-current={roleFilter === r ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold",
                  roleFilter === r ? "border-brand-100 bg-brand-50 text-brand-700" : "border-line-strong bg-surface text-ink-soft hover:bg-canvas",
                )}
              >
                {r ? ROLE_LABELS[r] : "All"} <span className="font-normal text-muted">{countOf(r)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <Card>
        <CardHeader title="Accounts" description={total > users.length ? `Showing ${users.length} of ${total}; search to narrow` : `${total} ${total === 1 ? "account" : "accounts"}`} />
        <CardBody>
          {users.length === 0 ? (
            <EmptyState title="No accounts match" description="Try another name, email or role." />
          ) : (
            <ul className="divide-y divide-line">
              {users.map((u) => (
                <li key={u.id} className="flex items-center gap-1">
                  <Link href={`/settings/users/${u.id}`} className="-ml-2 flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-3 hover:bg-canvas">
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
                    <span className="hidden w-28 shrink-0 text-right text-xs text-muted md:block">Since {formatDate(u.createdAt)}</span>
                    <ChevronRight className="hidden size-5 shrink-0 text-muted sm:block" aria-hidden="true" />
                  </Link>
                  {canDeleteAny && u.id !== me.id && canManageAccount(me.role, u.role) ? (
                    <DialogButton
                      label={null}
                      ariaLabel={`Delete ${u.name}`}
                      title={`Delete ${u.name}?`}
                      description="This cannot be undone."
                      icon={<Trash2 className="size-4" aria-hidden="true" />}
                      variant="secondary"
                      size="sm"
                      className="size-11 shrink-0 border-transparent px-0 text-brand-700 hover:border-brand-100 hover:bg-brand-50"
                    >
                      <DeleteUserForm userId={u.id} name={u.name} />
                    </DialogButton>
                  ) : (
                    <span className="size-11 shrink-0" aria-hidden="true" />
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {invites.length > 0 && (
        <Card className="mt-5">
          <CardHeader title="Waiting to accept" description={`${invites.length} open invitation${invites.length === 1 ? "" : "s"}`} />
          <CardBody>
            <ul className="divide-y divide-line">
              {invites.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{i.name}</p>
                    <p className="truncate text-sm text-muted">
                      {i.email} · {ROLE_LABELS[i.role as Role] ?? i.role} · valid until {formatDate(i.expiresAt)}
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
    </>
  );
}

function LimitReached() {
  return (
    <div className="mb-4">
      <Alert tone="warning">You have used all the accounts you may create. Ask a Global Administrator to raise your limit.</Alert>
    </div>
  );
}
