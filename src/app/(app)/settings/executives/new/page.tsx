import type { Metadata } from "next";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { ExecutiveForm } from "../executive-form";

export const metadata: Metadata = { title: "Add executive" };

export default async function NewExecutivePage() {
  await requireUser(USER_MANAGERS);
  const accounts = await prisma.user.findMany({ where: { role: "executive", executiveProfile: null }, orderBy: { name: "asc" } });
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
