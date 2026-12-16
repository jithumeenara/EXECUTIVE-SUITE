import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";
import { NavIcon } from "@/components/shell/nav-icon";
import { navFor } from "@/components/shell/nav-items";
import { EVERYONE, requireUser } from "@/lib/authz";
import { signOutAction } from "@/app/actions/auth";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).nav.more };
}

export default async function MorePage() {
  const [user, t] = await Promise.all([requireUser(EVERYONE), getDictionary()]);
  const items = navFor(user.role).filter((i) => !i.primary);
  return (
    <>
      <PageHeader title={t.nav.more} description={`${user.name} · ${t.roles[user.role]}`} />
      <Card>
        <ul className="divide-y divide-line">
          {items.map((i) => (
            <li key={i.key}>
              <Link href={i.href} className="flex h-14 items-center gap-3 px-4 font-medium hover:bg-canvas">
                <span className="grid size-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
                  <NavIcon name={i.key} />
                </span>
                <span className="flex-1">{t.nav[i.key]}</span>
                <ChevronRight className="size-5 text-muted" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <LockForm action={signOutAction} className="mt-4">
        <button type="submit" className="h-12 w-full rounded-card border border-line bg-surface font-semibold text-brand-700 hover:bg-brand-50">
          {t.common.signOut}
        </button>
      </LockForm>
    </>
  );
}
