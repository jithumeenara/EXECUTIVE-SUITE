import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { paiseToInput } from "@/lib/labels";
import { listVisibleExecutives } from "@/server/executives";
import { programmeOptions } from "@/server/options";
import { ExpenseForm } from "../../../finance-forms";
import { deleteFinanceEntry } from "../../../actions";

export const metadata: Metadata = { title: "Edit expense" };

export default async function EditExpensePage({ params }: PageProps<"/finance/expenses/[id]/edit">) {
  const user = await requireUser(MANAGERS);
  const { id } = await params;
  const e = await prisma.expense.findUnique({ where: { id } }).catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!e || (visible && !visible.includes(e.executiveId))) notFound();
  const [executives, programmes] = await Promise.all([listVisibleExecutives(user, { includeInactive: true }), programmeOptions(user, e.executiveId)]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit expense" back={{ href: "/finance", label: "Finance" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <ExpenseForm
            executives={executives.map((x) => ({ value: x.id, label: x.name }))}
            programmes={programmes}
            values={{
              id: e.id,
              executiveId: e.executiveId,
              amount: paiseToInput(e.amountPaise),
              spentOn: e.spentOn.toISOString().slice(0, 10),
              category: e.category,
              description: e.description,
              paidTo: e.paidTo ?? "",
              programmeId: e.programmeId ?? "",
            }}
          />
        </CardBody>
      </Card>
      <LockForm action={deleteFinanceEntry} className="mt-4 flex justify-end">
        <input type="hidden" name="id" value={e.id} />
        <input type="hidden" name="kind" value="expense" />
        <ConfirmSubmit message="Delete this expense?">Delete expense</ConfirmSubmit>
      </LockForm>
    </div>
  );
}
