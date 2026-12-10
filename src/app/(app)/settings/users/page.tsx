import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { ROLE_LABELS, ROLES, USER_MANAGERS, assignableRoles, type Role } from "@/lib/permissions";
import { formatDate } from "@/lib/time";
import { CreateUserForm } from "./user-forms";

export const metadata: Metadata = { title: "Users and roles" };

export default async function UsersPage() {
  const me = await requireUser(USER_MANAGERS);
  const rank = (r: string | null) => (ROLES as readonly string[]).indexOf(r ?? "");
  const users = (await prisma.user.findMany({ orderBy: { name: "asc" } })).sort((a, b) => rank(a.role) - rank(b.role));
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
        <Card className="lg:col-span-2">
          <CardHeader title="Create account" />
          <CardBody>
            <CreateUserForm roles={assignableRoles(me.role)} />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
