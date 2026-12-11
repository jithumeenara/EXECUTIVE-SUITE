import type { Metadata } from "next";
import Link from "next/link";
import { Badge, ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { redirect } from "next/navigation";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Executives" };

export default async function ExecutivesPage() {
  // Administrators (PAs and logins) and anyone allowed to edit executive details.
  const me = await requireUser(MANAGERS);
  if (!USER_MANAGERS.includes(me.role) && !me.canEditExecutives) redirect("/?denied=1");
  const canAdd = me.canEditExecutives && USER_MANAGERS.includes(me.role);
  const visible = await visibleExecutiveIds(me);
  const executives = await prisma.executive.findMany({ where: visible === null ? {} : { id: { in: visible } }, include: { user: { select: { email: true } } }, orderBy: { name: "asc" } });
  return (
    <>
      <PageHeader
        title="Executives"
        description="The people whose days are planned here."
        back={{ href: "/settings", label: "Settings" }}
        add={canAdd ? { href: "/settings/executives/new", label: "Add executive" } : null}
      />
      {executives.length === 0 ? (
        <EmptyState title="No executives yet" description={canAdd ? undefined : "A Global Administrator adds executives."} action={canAdd ? <ButtonLink href="/settings/executives/new">Add executive</ButtonLink> : undefined} />
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {executives.map((e) => (
              <li key={e.id}>
                <Link href={`/settings/executives/${e.id}/edit`} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{e.name}</p>
                    <p className="text-sm text-muted">
                      {[e.designation, e.user ? `Login: ${e.user.email}` : "No login linked", `Buffer ${e.defaultBufferMinutes} min`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {!e.active && <Badge>Inactive</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
