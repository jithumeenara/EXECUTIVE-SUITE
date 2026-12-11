import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { MANAGERS, executiveFilter, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { formatDateTime, toInputDate } from "@/lib/time";
import { VehicleForm } from "../../fleet-forms";

export const metadata: Metadata = { title: "Vehicle" };

export default async function VehiclePage({ params }: PageProps<"/travel/fleet/vehicles/[id]">) {
  const user = await requireUser(MANAGERS);
  const { id } = await params;
  const v = await prisma.vehicle.findUnique({ where: { id } }).catch(() => null);
  if (!v) notFound();
  const [drivers, trips] = await Promise.all([
    prisma.driver.findMany({ where: { OR: [{ active: true, isDriver: true }, { id: v.defaultDriverId ?? undefined }] }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.journeySegment.findMany({
      where: { vehicleId: id, journey: await executiveFilter(user) },
      orderBy: { departAt: "desc" },
      take: 10,
      select: { id: true, departAt: true, fromPlace: true, toPlace: true, journeyId: true, driverName: true },
    }),
  ]);
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title={v.registration} description={v.model ?? undefined} back={{ href: "/travel/fleet", label: "Drivers & vehicles" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <VehicleForm
            drivers={drivers.map((d) => ({ value: d.id, label: d.name }))}
            values={{
              id: v.id,
              registration: v.registration,
              model: v.model ?? "",
              seats: v.seats?.toString() ?? "",
              owner: v.owner ?? "",
              insuranceExpiry: toInputDate(v.insuranceExpiry),
              fitnessExpiry: toInputDate(v.fitnessExpiry),
              pucExpiry: toInputDate(v.pucExpiry),
              permitExpiry: toInputDate(v.permitExpiry),
              defaultDriverId: v.defaultDriverId ?? "",
              notes: v.notes ?? "",
              active: v.active,
            }}
          />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Recent trips" />
        <CardBody>
          {trips.length === 0 ? (
            <p className="text-sm text-muted">No trips yet.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {trips.map((t) => (
                <li key={t.id} className="py-2">
                  <Link href={`/travel/${t.journeyId}`} className="font-semibold hover:underline">
                    {t.fromPlace} → {t.toPlace}
                  </Link>
                  <span className="block text-muted">
                    {formatDateTime(t.departAt)}
                    {t.driverName ? ` · ${t.driverName}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
