import type { Metadata } from "next";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { VehicleForm } from "../../fleet-forms";

export const metadata: Metadata = { title: "Add vehicle" };

export default async function NewVehiclePage() {
  await requireUser(MANAGERS);
  const drivers = await prisma.driver.findMany({ where: { active: true, isDriver: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Add vehicle" back={{ href: "/travel/fleet", label: "Drivers & vehicles" }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <VehicleForm
            drivers={drivers.map((d) => ({ value: d.id, label: d.name }))}
            values={{ registration: "", model: "", seats: "", owner: "", insuranceExpiry: "", fitnessExpiry: "", pucExpiry: "", permitExpiry: "", defaultDriverId: "", notes: "", active: true }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
