import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { MANAGERS, executiveFilter, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { formatDateTime, toInputDate } from "@/lib/time";
import { DriverForm } from "../../fleet-forms";

export const metadata: Metadata = { title: "Driver" };

export default async function DriverPage({ params }: PageProps<"/travel/fleet/drivers/[id]">) {
  const user = await requireUser(MANAGERS);
  const { id } = await params;
  const d = await prisma.driver.findUnique({ where: { id } }).catch(() => null);
  if (!d) notFound();
  // Recent trips: only those of executives this user may see.
  const trips = await prisma.journeySegment.findMany({
    where: { driverId: id, journey: await executiveFilter(user) },
    orderBy: { departAt: "desc" },
    take: 10,
    select: { id: true, departAt: true, fromPlace: true, toPlace: true, journeyId: true },
  });
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title={d.name} back={{ href: "/travel/fleet", label: "Drivers & vehicles" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <DriverForm
            values={{
              id: d.id,
              name: d.name,
              phone: openField(d.phoneSealed, FIELD.driverPhone) ?? "",
              licenceNumber: openField(d.licenceNumberSealed, FIELD.driverLicence) ?? "",
              licenceExpiry: toInputDate(d.licenceExpiry),
              notes: d.notes ?? "",
              active: d.active,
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
                  <span className="block text-muted">{formatDateTime(t.departAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
