import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert, Badge, Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { paiseToInput } from "@/lib/labels";
import { toInputDate } from "@/lib/time";
import { getDictionary } from "@/i18n/server";
import { isScheduleApprover } from "@/server/change-requests";
import { isMonthClosed, moneyPeople } from "@/server/finance";
import { KEEP_HIDDEN, isGlobalAdmin, seesGlobalAdmin } from "@/lib/hidden-admin";
import { programmeOptions } from "@/server/options";
import { DeleteEntry, ExpenseForm } from "../../../finance-forms";

export const metadata: Metadata = { title: "Edit expense" };

export default async function EditExpensePage({ params }: PageProps<"/finance/expenses/[id]/edit">) {
  const user = await requireUser(MANAGERS);
  const t = (await getDictionary()).money;
  const { id } = await params;
  const e = await prisma.expense.findUnique({ where: { id }, include: { spentByUser: { select: { name: true, role: true } }, spentByDriver: { select: { name: true } } } }).catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!e || (visible && !visible.includes(e.executiveId))) notFound();
  const [programmes, people, approver, closed] = await Promise.all([programmeOptions(user, e.executiveId), moneyPeople(e.executiveId, user.role), isScheduleApprover(user, e.executiveId), isMonthClosed(e.executiveId, e.spentOn)]);
  const mayEdit = approver || (e.createdById === user.id && e.status !== "APPROVED");
  const back = `/finance?exec=${e.executiveId}&month=${e.spentOn.toISOString().slice(0, 7)}`;
  const tone = e.status === "APPROVED" ? "success" : e.status === "REJECTED" ? "danger" : "warning";
  // An expense the Global Administrator paid keeps them, without their id in the page (src/lib/hidden-admin.ts).
  const hiddenPayer = !!e.spentByUser && isGlobalAdmin(e.spentByUser.role) && !seesGlobalAdmin(user.role);
  const spentBy = hiddenPayer ? KEEP_HIDDEN : e.spentByUserId ? `u:${e.spentByUserId}` : e.spentByDriverId ? `d:${e.spentByDriverId}` : "";
  // The person already named stays in the list even if they are no longer one of the executive's people.
  const options = people.map((p) => ({ value: p.key, label: p.name }));
  // The Global Administrator reads "An admin" for everybody else (src/lib/hidden-admin.ts).
  const named = (e.spentByUser && (isGlobalAdmin(e.spentByUser.role) && !seesGlobalAdmin(user.role) ? (await getDictionary()).common.anAdmin : e.spentByUser.name)) ?? e.spentByDriver?.name;
  if (spentBy && named && !options.some((o) => o.value === spentBy)) options.push({ value: spentBy, label: named });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.expenseForm.editTitle} back={{ href: back, label: t.title }} actions={<Badge tone={tone}>{t.status[e.status]}</Badge>} />
      {e.status === "REJECTED" && e.decisionNote && <div className="mb-4"><Alert tone="danger">{t.pending.rejectedWith.replace("{reason}", e.decisionNote)}</Alert></div>}
      {closed ? (
        <Alert tone="warning">{t.closing.closedHint}</Alert>
      ) : !mayEdit ? (
        <Alert tone="warning">{t.errors.cannotEdit}</Alert>
      ) : (
        <>
          <Card>
            <CardBody className="pt-4 sm:pt-5">
              <ExpenseForm
                executives={[]}
                programmes={programmes}
                people={options}
                bill={e.receiptKey ? { id: e.id, name: e.receiptName ?? "" } : null}
                backHref={back}
                counts={approver}
                values={{
                  id: e.id,
                  executiveId: e.executiveId,
                  amount: paiseToInput(e.amountPaise),
                  spentOn: toInputDate(e.spentOn),
                  category: e.category,
                  mode: e.mode ?? "",
                  description: e.description,
                  paidTo: e.paidTo ?? "",
                  programmeId: e.programmeId ?? "",
                  spentBy,
                }}
              />
            </CardBody>
          </Card>
          <DeleteEntry id={e.id} kind="expense" />
        </>
      )}
    </div>
  );
}
