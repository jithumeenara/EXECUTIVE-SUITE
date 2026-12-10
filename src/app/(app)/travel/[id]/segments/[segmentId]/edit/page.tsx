import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { toInputDateTime } from "@/lib/time";
import { fleetOptions } from "@/server/options";
import { SegmentForm } from "../../../../segment-form";
import { segmentPhone } from "@/lib/field-crypto";

export const metadata: Metadata = { title: "Edit leg" };

export default async function EditSegmentPage({ params }: PageProps<"/travel/[id]/segments/[segmentId]/edit">) {
  const user = await requireUser(MANAGERS);
  const { id, segmentId } = await params;
  const s = await prisma.journeySegment.findFirst({ where: { id: segmentId, journeyId: id }, include: { journey: true } }).catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!s || (visible && !visible.includes(s.journey.executiveId))) notFound();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit leg" back={{ href: `/travel/${id}`, label: "Journey" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <SegmentForm
            fleet={await fleetOptions()}
            values={{
              id: s.id,
              journeyId: id,
              fromPlace: s.fromPlace,
              toPlace: s.toPlace,
              departAt: toInputDateTime(s.departAt),
              arriveAt: toInputDateTime(s.arriveAt),
              notes: s.notes ?? "",
              mode: s.mode,
              reference: s.reference ?? "",
              bookingRef: s.bookingRef ?? "",
              seat: s.seat ?? "",
              driverName: s.driverName ?? "",
              driverPhone: segmentPhone(s) ?? "",
              driverId: s.driverId ?? "",
              vehicleId: s.vehicleId ?? "",
              vehicleNumber: s.vehicleNumber ?? "",
              pickupPoint: s.pickupPoint ?? "",
              pickupStatus: s.pickupStatus,
              distanceKm: s.distanceKm?.toString() ?? "",
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
