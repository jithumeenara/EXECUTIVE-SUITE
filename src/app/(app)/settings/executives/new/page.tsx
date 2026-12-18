import type { Metadata } from "next";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { redirect } from "next/navigation";
import { MANAGERS, requireUser } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { ExecutiveForm } from "../executive-form";
import { getDictionary } from "@/i18n/server";
import { getTravelDefaults } from "@/server/system-settings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).executives.add };
}

export default async function NewExecutivePage() {
  const [me, dict] = await Promise.all([requireUser(MANAGERS), getDictionary()]);
  const t = dict.executives;
  // Adding an executive is an account decision: Global Administrator, or an Admin with the right.
  if (!me.canEditExecutives || !USER_MANAGERS.includes(me.role)) redirect("/?denied=1");
  const buffer = (await getTravelDefaults()).bufferMinutes;
  const accounts = await prisma.user.findMany({ where: { role: "executive", deletedAt: null, executiveProfile: null }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.add} back={{ href: "/settings/executives", label: t.title }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <ExecutiveForm
            accounts={accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.email})` }))}
            values={{ name: "", designation: "", phone: "", userId: "", defaultBufferMinutes: String(buffer), active: true }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
