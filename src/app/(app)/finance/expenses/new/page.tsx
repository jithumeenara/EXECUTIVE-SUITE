import type { Metadata } from "next";
import { Card, CardBody, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { todayKey } from "@/lib/time";
import { getDictionary } from "@/i18n/server";
import { isScheduleApprover } from "@/server/change-requests";
import { resolveExecutive } from "@/server/executives";
import { moneyPeople } from "@/server/finance";
import { programmeOptions } from "@/server/options";
import { ExpenseForm } from "../../finance-forms";

export const metadata: Metadata = { title: "Add expense" };

export default async function NewExpensePage({ searchParams }: PageProps<"/finance/expenses/new">) {
  const user = await requireUser(MANAGERS);
  const t = (await getDictionary()).money;
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title={t.noExecutive} />;
  const [programmes, people, counts] = await Promise.all([programmeOptions(user, executive.id), moneyPeople(executive.id, user.role), isScheduleApprover(user, executive.id)]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.expenseForm.newTitle} description={t.expenseForm.newHint} back={{ href: `/finance?exec=${executive.id}`, label: t.title }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <ExpenseForm
            executives={executives.map((e) => ({ value: e.id, label: e.name }))}
            programmes={programmes}
            people={people.map((p) => ({ value: p.key, label: p.name }))}
            backHref={`/finance?exec=${executive.id}`}
            counts={counts}
            values={{ executiveId: executive.id, amount: "", spentOn: todayKey(), category: "TRAVEL", mode: "", description: "", paidTo: "", programmeId: "", spentBy: "" }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
