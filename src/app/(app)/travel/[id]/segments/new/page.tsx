import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { toInputDateTime } from "@/lib/time";
import { fleetOptions } from "@/server/options";
import { SegmentForm } from "../../../segment-form";
import { emptySegment } from "../../../segment-fields";

export const metadata: Metadata = { title: "Add leg" };

export default async function NewSegmentPage({ params }: PageProps<"/travel/[id]/segments/new">) {
  const user = await requireUser(MANAGERS);
  const { id } = await params;
  const j = await prisma.journey.findUnique({ where: { id }, include: { segments: { orderBy: { position: "desc" }, take: 1 } } }).catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!j || (visible && !visible.includes(j.executiveId))) notFound();
  const last = j.segments[0];
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Add leg" description={`${j.origin} → ${j.destination}`} back={{ href: `/travel/${j.id}`, label: "Journey" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <SegmentForm
            fleet={await fleetOptions()}
            values={{
              ...emptySegment,
              journeyId: j.id,
              fromPlace: last?.toPlace ?? j.origin,
              toPlace: j.destination,
              departAt: toInputDateTime(last?.arriveAt ?? j.plannedDeparture),
              arriveAt: last ? "" : toInputDateTime(j.plannedArrival),
              notes: "",
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
