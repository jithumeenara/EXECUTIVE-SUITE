import type { Metadata } from "next";
import Link from "next/link";
import { Badge, ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { redirect } from "next/navigation";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).executives.title };
}

export default async function ExecutivesPage() {
  // Administrators (PAs and logins) and anyone allowed to edit executive details.
  const [me, dict] = await Promise.all([requireUser(MANAGERS), getDictionary()]);
  const t = dict.executives;
  if (!USER_MANAGERS.includes(me.role) && !me.canEditExecutives) redirect("/?denied=1");
  const canAdd = me.canEditExecutives && USER_MANAGERS.includes(me.role);
  const visible = await visibleExecutiveIds(me);
  const executives = await prisma.executive.findMany({ where: visible === null ? {} : { id: { in: visible } }, include: { user: { select: { email: true } } }, orderBy: { name: "asc" } });
  return (
    <>
      <PageHeader
        title={t.title}
        description={t.desc}
        back={{ href: "/settings", label: t.back }}
        add={canAdd ? { href: "/settings/executives/new", label: t.add } : null}
      />
      {executives.length === 0 ? (
        <EmptyState title={t.none} description={canAdd ? undefined : t.noneHint} action={canAdd ? <ButtonLink href="/settings/executives/new">{t.add}</ButtonLink> : undefined} />
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {executives.map((e) => (
              <li key={e.id}>
                <Link href={`/settings/executives/${e.id}/edit`} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{e.name}</p>
                    <p className="text-sm text-muted">
                      {[e.designation, e.user ? fmt(t.login, { email: e.user.email }) : t.noLogin, fmt(t.buffer, { min: e.defaultBufferMinutes })].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {!e.active && <Badge>{t.inactive}</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
