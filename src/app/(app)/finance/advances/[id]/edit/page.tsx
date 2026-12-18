import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert, Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { paiseToInput } from "@/lib/labels";
import { toInputDate } from "@/lib/time";
import { getDictionary } from "@/i18n/server";
import { listVisibleExecutives } from "@/server/executives";
import { isMonthClosed } from "@/server/finance";
import { AdvanceForm, DeleteEntry } from "../../../finance-forms";

export const metadata: Metadata = { title: "Edit advance" };

export default async function EditAdvancePage({ params }: PageProps<"/finance/advances/[id]/edit">) {
  const user = await requireUser(MANAGERS);
  const t = (await getDictionary()).money;
  const { id } = await params;
  const a = await prisma.advance.findUnique({ where: { id } }).catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!a || (visible && !visible.includes(a.executiveId))) notFound();
  const [executives, closed] = await Promise.all([listVisibleExecutives(user, { includeInactive: true }), isMonthClosed(a.executiveId, a.receivedOn)]);
  const back = `/finance?exec=${a.executiveId}&month=${a.receivedOn.toISOString().slice(0, 7)}`;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.advanceForm.editTitle} back={{ href: back, label: t.title }} />
      {closed ? (
        <Alert tone="warning">{t.closing.closedHint}</Alert>
      ) : (
        <>
          <Card>
            <CardBody className="pt-4 sm:pt-5">
              <AdvanceForm
                executives={executives.map((e) => ({ value: e.id, label: e.name }))}
                backHref={back}
                values={{ id: a.id, executiveId: a.executiveId, amount: paiseToInput(a.amountPaise), receivedOn: toInputDate(a.receivedOn), mode: a.mode ?? "", source: a.source ?? "", note: a.note ?? "" }}
              />
            </CardBody>
          </Card>
          <DeleteEntry id={a.id} kind="advance" />
        </>
      )}
    </div>
  );
}
