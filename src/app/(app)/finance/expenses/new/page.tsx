import type { Metadata } from "next";
import { Card, CardBody, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { programmeOptions } from "@/server/options";
import { ExpenseForm } from "../../finance-forms";

export const metadata: Metadata = { title: "Record expense" };

export default async function NewExpensePage({ searchParams }: PageProps<"/finance/expenses/new">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title="Add the executive's profile first" />;
  const programmes = await programmeOptions(user, executive.id);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Record expense" back={{ href: "/finance", label: "Finance" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <ExpenseForm
            executives={executives.map((e) => ({ value: e.id, label: e.name }))}
            programmes={programmes}
            values={{ executiveId: executive.id, amount: "", spentOn: todayKey(), category: "TRAVEL", description: "", paidTo: "", programmeId: typeof sp.programme === "string" ? sp.programme : "" }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
