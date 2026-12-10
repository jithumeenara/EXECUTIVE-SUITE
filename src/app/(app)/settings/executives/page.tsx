import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge, ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Executives" };

export default async function ExecutivesPage() {
  await requireUser(USER_MANAGERS);
  const executives = await prisma.executive.findMany({ include: { user: { select: { email: true } } }, orderBy: { name: "asc" } });
  return (
    <>
      <PageHeader
        title="Executives"
        description="The people whose days are planned here."
        back={{ href: "/settings", label: "Settings" }}
        actions={
          <ButtonLink href="/settings/executives/new">
            <Plus className="size-4" aria-hidden="true" /> Add executive
          </ButtonLink>
        }
      />
      {executives.length === 0 ? (
        <EmptyState title="No executives yet" action={<ButtonLink href="/settings/executives/new">Add executive</ButtonLink>} />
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
