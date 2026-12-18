import type { Metadata } from "next";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { VehicleForm } from "../../fleet-forms";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).travel.fleet.form.add };
}

export default async function NewVehiclePage() {
  const [, dict] = await Promise.all([requireUser(MANAGERS), getDictionary()]);
  const t = dict.travel.fleet;
  const drivers = await prisma.driver.findMany({ where: { active: true, isDriver: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.form.add} back={{ href: "/travel/fleet", label: t.title }} />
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
