import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { PersonForm, VehicleForm } from "../forms";
import "@/app/people.css";

export default signedIn(async function NewPage({ searchParams }: PageProps<"/settings/people/new">) {
  const { kind } = await searchParams;
  const t = await getDictionary();
  const w = t.people;
  const vehicle = kind === "vehicle";
  const drivers = vehicle ? await prisma.person.findMany({ where: { role: "driver", active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  return (
    <>
      <PageHeader title={vehicle ? w.addVehicle : w.addPerson} leading={<BackLink href="/settings/people" label={t.common.back} />} />
      <PageBody>{vehicle ? <VehicleForm drivers={drivers} /> : <PersonForm />}</PageBody>
    </>
  );
});
