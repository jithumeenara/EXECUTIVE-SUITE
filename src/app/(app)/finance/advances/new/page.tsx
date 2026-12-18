import type { Metadata } from "next";
import { Card, CardBody, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { todayKey } from "@/lib/time";
import { getDictionary } from "@/i18n/server";
import { resolveExecutive } from "@/server/executives";
import { AdvanceForm } from "../../finance-forms";

export const metadata: Metadata = { title: "Add advance" };

export default async function NewAdvancePage({ searchParams }: PageProps<"/finance/advances/new">) {
  const user = await requireUser(MANAGERS);
  const t = (await getDictionary()).money;
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title={t.noExecutive} />;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.advanceForm.newTitle} description={t.advanceForm.newHint} back={{ href: `/finance?exec=${executive.id}`, label: t.title }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <AdvanceForm
            executives={executives.map((e) => ({ value: e.id, label: e.name }))}
            backHref={`/finance?exec=${executive.id}`}
            values={{ executiveId: executive.id, amount: "", receivedOn: todayKey(), mode: "", source: "", note: "" }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
