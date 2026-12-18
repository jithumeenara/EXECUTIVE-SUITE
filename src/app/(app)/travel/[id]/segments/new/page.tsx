import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { seesJourney } from "@/server/programme-privacy";
import { istDateKey, toInputDateTime } from "@/lib/time";
import { driverOfDay } from "@/server/day-drivers";
import { fleetOptions } from "@/server/options";
import { SegmentForm } from "../../../segment-form";
import { emptySegment } from "../../../segment-fields";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).travel.legPage.addTitle };
}

export default async function NewSegmentPage({ params }: PageProps<"/travel/[id]/segments/new">) {
  const [user, dict] = await Promise.all([requireUser(MANAGERS), getDictionary()]);
  const t = dict.travel.legPage;
  const { id } = await params;
  const j = await prisma.journey.findUnique({ where: { id }, include: { segments: { orderBy: { position: "desc" }, take: 1 } } }).catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!j || (visible && !visible.includes(j.executiveId))) notFound();
  if (!(await seesJourney(user, j.id))) notFound();
  const last = j.segments[0];
  const departs = last?.arriveAt ?? j.plannedDeparture;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.addTitle} description={`${j.origin} → ${j.destination}`} back={{ href: `/travel/${j.id}`, label: t.back }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <SegmentForm
            fleet={await fleetOptions()}
            values={{
              ...emptySegment,
              driverId: (await driverOfDay(j.executiveId, istDateKey(departs)))?.id,
              journeyId: j.id,
              fromPlace: last?.toPlace ?? j.origin,
              toPlace: j.destination,
              departAt: toInputDateTime(departs),
              arriveAt: last ? "" : toInputDateTime(j.plannedArrival),
              notes: "",
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
