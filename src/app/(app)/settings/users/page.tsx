import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound, Pencil, Phone, Search, ShieldCheck, ShieldAlert, Send, Trash2, UserPlus } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { staffContacts } from "@/server/staff";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { loginLabel } from "@/lib/login-name";
import { DialogButton } from "@/components/dialog";
import { requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { ROLES, USER_MANAGERS, assignableRoles, canManageAccount, type Role } from "@/lib/permissions";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { revokeInvitation } from "../actions";
import { shortDate } from "@/i18n/dates";
import { limitUse, remaining } from "@/server/accounts";
import { cn } from "@/components/ui";
import { CreateUserForm, DeleteUserForm, EditUserForm, InviteForm } from "./user-forms";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { staffCategories } from "@/server/staff-categories";
import { seesGlobalAdmin, visibleAccounts } from "@/lib/hidden-admin";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).users.title };
}

/** Desktop columns: person · role · phone · sign-in · Telegram · actions (one list, a table from 768 px). */
const COLS = "md:grid md:grid-cols-[minmax(0,2.4fr)_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_6.5rem] md:items-center md:gap-4";

const PAGE = 100;

export default async function UsersPage({ searchParams }: PageProps<"/settings/users">) {
  const [me, t, locale] = await Promise.all([requireUser(USER_MANAGERS), getDictionary(), getLocale()]);
  const u_ = t.users;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const roleFilter = typeof sp.role === "string" && (ROLES as readonly string[]).includes(sp.role) ? (sp.role as Role) : null;
  const deleted = sp.deleted === "1";
  const rank = (r: string | null) => (ROLES as readonly string[]).indexOf(r ?? "");
  // Only the Global Administrator sees the Global Administrator (rows, counts, the filter).
  const shownRoles = ROLES.filter((r) => r !== "superadmin" || seesGlobalAdmin(me.role));
  const where = {
    deletedAt: null,
    AND: [visibleAccounts(me.role)],
    ...(roleFilter ? { role: roleFilter } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }] } : {}),
  };
  const [found, total, counts, invites, limits] = await Promise.all([
    prisma.user.findMany({ where, orderBy: { name: "asc" }, take: PAGE, include: { telegramLink: { select: { userId: true } }, staffMember: { select: { id: true } } } }),
    prisma.user.count({ where }),
    prisma.user.groupBy({ by: ["role"], where: { deletedAt: null, AND: [visibleAccounts(me.role)] }, _count: true }),
    prisma.invitation.findMany({ where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } }),
    me.role === "admin" ? limitUse(me.id) : null,
  ]);
  const users = found.sort((a, b) => rank(a.role) - rank(b.role) || a.name.localeCompare(b.name));
  const contacts = await staffContacts(users.map((u) => u.id));
  const roles = assignableRoles(me.role);
  const categories = (await staffCategories(locale)).map((c) => ({ value: c.id, label: c.label }));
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
        title={u_.title}
        description={me.role === "superadmin" ? u_.descAll : u_.descAdmin}
        back={{ href: "/settings", label: t.settingsMenu.title }}
        actions={
          // Always rendered: when the last allowed invitation is made, the popup must stay open to show its link.
          <>
            <DialogButton label={u_.invite} title={u_.inviteTitle} description={u_.inviteDesc} icon={<UserPlus className="size-4" aria-hidden="true" />} size="sm" className="sm:h-11 sm:px-4">
              {!canCreate && <LimitReached text={u_.limitReached} />}
              <InviteForm roles={roles} />
            </DialogButton>
            <DialogButton
              label={u_.addUser}
              title={u_.addUserTitle}
              description={u_.addUserDesc}
              icon={<KeyRound className="size-4" aria-hidden="true" />}
              variant="secondary"
              size="sm"
              className="sm:h-11 sm:px-4"
            >
              {!canCreate && <LimitReached text={u_.limitReached} />}
              <CreateUserForm roles={roles} />
            </DialogButton>
          </>
        }
      />

      {deleted && (
        <div className="mb-4">
          <Alert tone="success">{u_.deleted}</Alert>
        </div>
      )}
      {limits && (limits.createLimit !== null || limits.deleteLimit !== null) && (
        <div className="mb-4">
          <Alert tone={canCreate ? "info" : "warning"} title={u_.yourLimits}>
            {limits.createLimit !== null && (
              <span className="block">
                {fmt(u_.createUse, { used: limits.created, limit: limits.createLimit })}
                {canCreate ? fmt(u_.createLeft, { left: remaining(limits.createLimit, limits.created) ?? "" }) : u_.createAsk}
              </span>
            )}
            {limits.deleteLimit !== null && (
              <span className="block">
                {fmt(u_.deleteUse, { used: limits.deleted, limit: limits.deleteLimit })}
              </span>
            )}
          </Alert>
        </div>
      )}

      <form role="search" className="mb-3 flex gap-2" action="/settings/users">
        {roleFilter && <input type="hidden" name="role" value={roleFilter} />}
        <label htmlFor="user-search" className="sr-only">
          {u_.search}
        </label>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input id="user-search" name="q" type="search" defaultValue={q} placeholder={u_.search} className="block h-11 w-full rounded-lg border border-line-strong bg-surface pl-9 pr-3 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100" />
        </div>
      </form>
      <nav aria-label={u_.filterRole} className="-mx-4 mb-4 overflow-x-auto px-4">
        <ul className="flex gap-2 whitespace-nowrap">
          {[null, ...shownRoles].map((r) => (
            <li key={r ?? "all"}>
              <Link
                href={filterHref(r)}
                aria-current={roleFilter === r ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold",
                  roleFilter === r ? "border-brand-100 bg-brand-50 text-brand-700" : "border-line-strong bg-surface text-ink-soft hover:bg-canvas",
                )}
              >
                {r ? t.roles[r] : u_.all} <span className="font-normal text-muted">{countOf(r)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <Card>
        <CardHeader
          title={t.settingsMenu.users}
          description={total > users.length ? fmt(u_.showing, { shown: users.length, total }) : total === 1 ? u_.oneAccount : fmt(u_.accounts, { count: total })}
        />
        <CardBody>
          {users.length === 0 ? (
            <EmptyState title={u_.noMatch} description={u_.noMatchHint} />
          ) : (
            <>
              {/* Column names on desktop only (each cell also names itself for screen readers). */}
              <div className={cn("hidden border-b border-line pb-2 text-xs font-semibold uppercase tracking-wide text-muted", COLS)} aria-hidden="true">
                <span>{u_.person}</span>
                <span>{u_.role}</span>
                <span>{u_.phone}</span>
                <span>{u_.security}</span>
                <span>{u_.telegram}</span>
                <span className="text-right">{u_.actions}</span>
              </div>
              <ul className="divide-y divide-line">
                {users.map((u) => {
                  const role = (u.role ?? "pa") as Role;
                  const self = u.id === me.id;
                  const manageable = !self && canManageAccount(me.role, u.role);
                  const phone = contacts.get(u.id)?.phone ?? null;
                  return (
                    <li key={u.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 py-3", COLS)}>
                      <Link href={`/settings/users/${u.id}`} className="order-1 -mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1 hover:bg-canvas md:order-none">
                        <Avatar userId={u.id} name={u.name} photoVersion={contacts.get(u.id)?.photoVersion} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate font-semibold">{u.name}</span>
                            {self && <Badge tone="info">{u_.you}</Badge>}
                            {u.banned && <Badge tone="danger">{u_.blocked}</Badge>}
                          </span>
                          <span className="block truncate text-sm text-muted">{loginLabel(u.email)}</span>
                        </span>
                      </Link>
                      {/* Phone: name and buttons on the first line, the rest below. */}
                      <span className="order-3 basis-full md:hidden" aria-hidden="true" />
                      <span className="order-4 min-w-0 md:order-none">
                        <span className="sr-only">{u_.role}: </span>
                        <Badge tone={role === "superadmin" || role === "admin" ? "brand" : "neutral"}>{t.roles[role] ?? u.role}</Badge>
                      </span>
                      <span className="order-4 min-w-0 truncate text-sm md:order-none">
                        <span className="sr-only">{u_.phone}: </span>
                        {phone ? (
                          <a href={`tel:${phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 text-ink-soft hover:underline">
                            <Phone className="size-3.5 shrink-0" aria-hidden="true" />
                            {phone}
                          </a>
                        ) : (
                          <span className="hidden text-muted md:inline">{u_.noPhone}</span>
                        )}
                      </span>
                      <span className="order-4 text-sm md:order-none">
                        <span className="sr-only">{u_.security}: </span>
                        {u.twoFactorEnabled ? (
                          <span className="inline-flex items-center gap-1 font-medium text-success-600">
                            <ShieldCheck className="size-4" aria-hidden="true" />
                            {u_.twoStepOn}
                          </span>
                        ) : (
                          <span className={cn("inline-flex items-center gap-1 font-medium", role === "executive" ? "text-muted" : "text-warning-600")}>
                            <ShieldAlert className="size-4" aria-hidden="true" />
                            {u_.noTwoStep}
                          </span>
                        )}
                      </span>
                      <span className="order-4 text-sm md:order-none">
                        <span className="sr-only">{u_.telegram}: </span>
                        <span className={cn("inline-flex items-center gap-1", u.telegramLink ? "font-medium text-ink-soft" : "text-muted")}>
                          <Send className="size-3.5" aria-hidden="true" />
                          {u.telegramLink ? u_.linked : u_.notLinked}
                        </span>
                      </span>
                      <span className="order-2 ml-auto flex shrink-0 items-center justify-end gap-1 md:order-none">
                        {u.staffMember ? (
                          // A staff member's login: name, phone and access are set on their Staff page.
                          <Link href={`/settings/staff/${u.staffMember.id}`} className={buttonClass("secondary", "sm", "size-10 shrink-0 px-0")} aria-label={fmt(u_.editTitle, { name: u.name })} title={t.staffLogin.inUsers}>
                            <Pencil className="size-4" aria-hidden="true" />
                          </Link>
                        ) : manageable && (
                          <DialogButton
                            label={null}
                            ariaLabel={fmt(u_.editTitle, { name: u.name })}
                            title={fmt(u_.editTitle, { name: u.name })}
                            description={u_.editDesc}
                            icon={<Pencil className="size-4" aria-hidden="true" />}
                            variant="secondary"
                            size="sm"
                            className="size-10 shrink-0 px-0"
                          >
                            <EditUserForm userId={u.id} name={u.name} phone={phone ?? ""} categoryId={contacts.get(u.id)?.categoryId ?? ""} categories={categories} role={role} roles={roles} />
                          </DialogButton>
                        )}
                        {manageable && canDeleteAny ? (
                          <DialogButton
                            label={null}
                            ariaLabel={fmt(u_.delete, { name: u.name })}
                            title={fmt(u_.deleteAsk, { name: u.name })}
                            description={u_.cannotUndo}
                            icon={<Trash2 className="size-4" aria-hidden="true" />}
                            variant="secondary"
                            size="sm"
                            className="size-10 shrink-0 px-0 text-brand-700 hover:border-brand-100 hover:bg-brand-50"
                          >
                            <DeleteUserForm userId={u.id} name={u.name} />
                          </DialogButton>
                        ) : (
                          <span className="hidden size-10 md:block" aria-hidden="true" />
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </CardBody>
      </Card>

      {invites.length > 0 && (
        <Card className="mt-5">
          <CardHeader title={u_.waiting} description={invites.length === 1 ? u_.oneInvite : fmt(u_.openInvites, { count: invites.length })} />
          <CardBody>
            <ul className="divide-y divide-line">
              {invites.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{i.name}</p>
                    <p className="truncate text-sm text-muted">
                      {i.email} · {t.roles[i.role as Role] ?? i.role} · {fmt(u_.validUntil, { date: shortDate(i.expiresAt, locale) })}
                    </p>
                  </div>
                  {canManageAccount(me.role, i.role) && (
                    <LockForm action={revokeInvitation}>
                      <input type="hidden" name="id" value={i.id} />
                      <ConfirmSubmit message={fmt(u_.cancelInvite, { name: i.name })} variant="secondary">
                        {t.common.cancel}
                      </ConfirmSubmit>
                    </LockForm>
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

function LimitReached({ text }: { text: string }) {
  return (
    <div className="mb-4">
      <Alert tone="warning">{text}</Alert>
    </div>
  );
}
