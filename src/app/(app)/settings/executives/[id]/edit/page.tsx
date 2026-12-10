import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { ExecutiveForm, PaAssignmentForm } from "../../executive-form";

export const metadata: Metadata = { title: "Edit executive" };

export default async function EditExecutivePage({ params }: PageProps<"/settings/executives/[id]/edit">) {
  await requireUser(USER_MANAGERS);
  const { id } = await params;
  const e = await prisma.executive.findUnique({ where: { id } }).catch(() => null);
  if (!e) notFound();
  const [accounts, pas, assigned] = await Promise.all([
    prisma.user.findMany({
      where: { role: "executive", OR: [{ executiveProfile: null }, { executiveProfile: { id: e.id } }] },
      orderBy: { name: "asc" },
    }),
    prisma.user.findMany({ where: { role: "pa", OR: [{ banned: false }, { banned: null }] }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } }),
    prisma.executiveAssignment.findMany({ where: { executiveId: e.id } }),
  ]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit executive" back={{ href: "/settings/executives", label: "Executives" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <ExecutiveForm
            accounts={accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.email})` }))}
            values={{
              id: e.id,
              name: e.name,
              designation: e.designation ?? "",
              phone: e.phone ?? "",
              userId: e.userId ?? "",
              defaultBufferMinutes: String(e.defaultBufferMinutes),
              active: e.active,
            }}
          />
        </CardBody>
      </Card>
      <Card className="mt-4">
        <CardHeader title="PAs" description="Who looks after this executive." />
        <CardBody>
          <PaAssignmentForm
            executiveId={e.id}
            pas={pas.map((p) => ({ value: p.id, label: `${p.name} (${p.email})` }))}
            primary={assigned.find((a) => a.role === "PRIMARY")?.userId ?? ""}
            backups={assigned.filter((a) => a.role === "BACKUP").map((a) => a.userId)}
          />
        </CardBody>
      </Card>
    </div>
  );
}
