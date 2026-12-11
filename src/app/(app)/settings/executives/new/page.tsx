import type { Metadata } from "next";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { redirect } from "next/navigation";
import { MANAGERS, requireUser } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { ExecutiveForm } from "../executive-form";

export const metadata: Metadata = { title: "Add executive" };

export default async function NewExecutivePage() {
  const me = await requireUser(MANAGERS);
  // Adding an executive is an account decision: Global Administrator, or an Admin with the right.
  if (!me.canEditExecutives || !USER_MANAGERS.includes(me.role)) redirect("/?denied=1");
  const accounts = await prisma.user.findMany({ where: { role: "executive", deletedAt: null, executiveProfile: null }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Add executive" back={{ href: "/settings/executives", label: "Executives" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <ExecutiveForm
            accounts={accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.email})` }))}
            values={{ name: "", designation: "", phone: "", userId: "", defaultBufferMinutes: "15", active: true }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
