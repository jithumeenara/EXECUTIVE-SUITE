import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import type { CurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { may } from "@/lib/roles";
import { todayKey } from "@/lib/time";
import { getBases } from "@/server/stays";
import { PersonForm, VehicleForm } from "../forms";
import "@/app/fund-settings.css";
import "@/app/people.css";

export default signedIn(async function NewPage({ searchParams, user }: PageProps<"/settings/people/new"> & { user: CurrentUser }) {
  const { kind } = await searchParams;
  const t = await getDictionary();
  const w = t.people;
  const vehicle = kind === "vehicle";
  const ga = may(user.role, "accounts");
  const taken = ga && (await prisma.user.count({ where: { alertLabel: "executive" } })) > 0;
  const drivers = vehicle ? await prisma.person.findMany({ where: { role: "driver", active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  const bases = ((await getBases())?.list ?? []).map((b) => ({ id: b.id, name: b.label || t.stay.kinds[b.kind] }));
  return (
    <>
      <PageHeader title={vehicle ? w.addVehicle : w.addPerson} leading={<BackLink href="/settings/people" label={t.common.back} />} />
      <PageBody>{vehicle ? <VehicleForm drivers={drivers} /> : <PersonForm bases={bases} mayLogin={ga} executiveTaken={taken} today={todayKey()} />}</PageBody>
    </>
  );
});
