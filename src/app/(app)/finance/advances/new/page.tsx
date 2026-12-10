import type { Metadata } from "next";
import { Card, CardBody, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { AdvanceForm } from "../../finance-forms";

export const metadata: Metadata = { title: "Record advance" };

export default async function NewAdvancePage({ searchParams }: PageProps<"/finance/advances/new">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title="Add the executive's profile first" />;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Record advance" description="Money received for the executive's office expenses." back={{ href: "/finance", label: "Finance" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <AdvanceForm executives={executives.map((e) => ({ value: e.id, label: e.name }))} values={{ executiveId: executive.id, amount: "", receivedOn: todayKey(), source: "", note: "" }} />
        </CardBody>
      </Card>
    </div>
  );
}
