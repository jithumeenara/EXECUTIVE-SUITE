import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader } from "@/components/ui/page";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import type { CurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { may } from "@/lib/roles";
import { todayKey } from "@/lib/time";
import { titleOf } from "@/lib/member-title";
import { usualCar } from "@/server/day-cars";
import { getMember } from "@/server/member";
import { getBases } from "@/server/stays";
import { PersonForm, VehicleForm } from "../forms";
import "@/app/fund-settings.css";
import "@/app/people.css";

export default signedIn(async function NewPage({ searchParams, user }: PageProps<"/settings/people/new"> & { user: CurrentUser }) {
  const { kind, login } = await searchParams;
  const t = await getDictionary();
  const w = t.people;
  const vehicle = kind === "vehicle";
  const ga = may(user.role, "accounts");
  const taken = ga && (await prisma.user.count({ where: { alertLabel: "executive" } })) > 0;
  // From Settings: the login of the member themself, once.
  const member = ga && !taken && login === "member" ? await getMember() : null;
  const drivers = vehicle ? await prisma.person.findMany({ where: { role: "driver", active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  const bases = ((await getBases())?.list ?? []).map((b) => ({ id: b.id, name: b.label || t.stay.kinds[b.kind] }));
  return (
    <>
      <PageHeader title={vehicle ? w.addVehicle : member ? fmt(t.logins.member, { title: titleOf(t, member) }) : w.addPerson} leading={<BackLink href={member ? "/settings?tab=office" : "/settings/people"} label={t.common.back} />} />
      <PageBody>
        {member ? <Note>{t.logins.memberLead}</Note> : null}
        {vehicle ? <VehicleForm usual={!(await usualCar()).vehicleId} drivers={drivers} /> : <PersonForm forMember={member?.name} leadership={ga ? { on: false, other: await prisma.person.findFirst({ where: { officeLeader: true }, select: { id: true, name: true } }), telegram: false } : undefined} bases={bases} mayLogin={ga} executiveTaken={taken} today={todayKey()} />}
      </PageBody>
    </>
  );
});
