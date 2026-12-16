import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { paiseToInput } from "@/lib/labels";
import { listVisibleExecutives } from "@/server/executives";
import { AdvanceForm } from "../../../finance-forms";
import { deleteFinanceEntry } from "../../../actions";

export const metadata: Metadata = { title: "Edit advance" };

export default async function EditAdvancePage({ params }: PageProps<"/finance/advances/[id]/edit">) {
  const user = await requireUser(MANAGERS);
  const { id } = await params;
  const a = await prisma.advance.findUnique({ where: { id } }).catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!a || (visible && !visible.includes(a.executiveId))) notFound();
  const executives = await listVisibleExecutives(user, { includeInactive: true });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit advance" back={{ href: "/finance", label: "Finance" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <AdvanceForm
            executives={executives.map((e) => ({ value: e.id, label: e.name }))}
            values={{ id: a.id, executiveId: a.executiveId, amount: paiseToInput(a.amountPaise), receivedOn: a.receivedOn.toISOString().slice(0, 10), source: a.source ?? "", note: a.note ?? "" }}
          />
        </CardBody>
      </Card>
      <LockForm action={deleteFinanceEntry} className="mt-4 flex justify-end">
        <input type="hidden" name="id" value={a.id} />
        <input type="hidden" name="kind" value="advance" />
        <ConfirmSubmit message="Delete this advance?">Delete advance</ConfirmSubmit>
      </LockForm>
    </div>
  );
}
