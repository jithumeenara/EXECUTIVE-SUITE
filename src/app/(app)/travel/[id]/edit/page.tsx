import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { toInputDateTime } from "@/lib/time";
import { listVisibleExecutives } from "@/server/executives";
import { programmeOptions } from "@/server/options";
import { JourneyForm } from "../../journey-form";

export const metadata: Metadata = { title: "Edit journey" };

export default async function EditJourneyPage({ params }: PageProps<"/travel/[id]/edit">) {
  const user = await requireUser(MANAGERS);
  const { id } = await params;
  const j = await prisma.journey.findUnique({ where: { id } }).catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!j || (visible && !visible.includes(j.executiveId))) notFound();
  const [executives, programmes] = await Promise.all([listVisibleExecutives(user, { includeInactive: true }), programmeOptions(user, j.executiveId)]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit journey" back={{ href: `/travel/${j.id}`, label: "Journey" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <JourneyForm
            cancelHref={`/travel/${j.id}`}
            executives={executives.map((e) => ({ value: e.id, label: e.name }))}
            programmes={programmes}
            values={{
              id: j.id,
              executiveId: j.executiveId,
              fromProgrammeId: j.fromProgrammeId ?? "",
              toProgrammeId: j.toProgrammeId ?? "",
              origin: j.origin,
              destination: j.destination,
              plannedDeparture: toInputDateTime(j.plannedDeparture),
              plannedArrival: toInputDateTime(j.plannedArrival),
              status: j.status,
              notes: j.notes ?? "",
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
