import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { mayAddLogins, mayAddPeople, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { may } from "@/lib/roles";
import { todayKey } from "@/lib/time";
import { usualCar } from "@/server/day-cars";
import { PersonForm, VehicleForm } from "../forms";
import { carOffices, officesFor } from "../offices";
import "@/app/fund-settings.css";
import "@/app/people.css";

// A vehicle: every office login. A person: whoever may add people (DECISIONS 117); the member has their own page.
export default signedIn(async function NewPage({ searchParams, user }: PageProps<"/settings/people/new"> & { user: CurrentUser }) {
  const vehicle = (await searchParams).kind === "vehicle";
  if (!vehicle && !mayAddPeople(user)) notFound();
  const t = await getDictionary();
  const ga = may(user.role, "accounts");
  const drivers = vehicle ? await prisma.person.findMany({ where: { role: "driver", active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  return (
    <>
      <PageHeader title={vehicle ? t.people.addVehicle : t.people.addPerson} leading={<BackLink href="/settings/people" label={t.common.back} />} />
      <PageBody>
        {vehicle ? (
          <VehicleForm usual={!(await usualCar()).vehicleId} drivers={drivers} offices={await carOffices(t)} />
        ) : (
          <PersonForm ga={ga} leadership={ga ? { on: false, other: await prisma.person.findFirst({ where: { officeLeader: true }, select: { id: true, name: true } }), telegram: false } : undefined} bases={await officesFor(t, ga)} mayLogin={mayAddLogins(user)} today={todayKey()} />
        )}
      </PageBody>
    </>
  );
});
