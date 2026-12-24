import Link from "next/link";
import { signedIn } from "@/components/page-boundary";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Empty, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { PERSON_ROLES, isPersonRole } from "@/lib/people";
import "@/app/people.css";

// People and vehicles without a login: every office login. Never deleted, only switched off.
export default signedIn(async function PeoplePage() {
  const t = await getDictionary();
  const w = t.people;
  const [people, vehicles] = await Promise.all([
    prisma.person.findMany({ select: { id: true, name: true, role: true, active: true } }),
    prisma.vehicle.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true, number: true, active: true, defaultDriver: { select: { name: true } } } }),
  ]);
  const order = (r: string) => PERSON_ROLES.indexOf(isPersonRole(r) ? r : "other");
  const sorted = [...people].sort((a, b) => Number(b.active) - Number(a.active) || order(a.role) - order(b.role) || a.name.localeCompare(b.name));
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href="/settings" label={t.common.back} />} />
      <PageBody>
        <SectionTitle>{w.people}</SectionTitle>
        {sorted.length === 0 ? (
          <Empty>{w.noPeople}</Empty>
        ) : (
          <ListBox>
            {sorted.map((p) => (
              <ListRow
                key={p.id}
                href={`/settings/people/${p.id}`}
                title={
                  <>
                    {p.name}
                    {p.active ? null : <span className="tag tag-off">{w.off}</span>}
                  </>
                }
                note={isPersonRole(p.role) ? w.roles[p.role] : p.role}
              />
            ))}
          </ListBox>
        )}
        <Link href="/settings/people/new?kind=person" className="btn-big btn-sec people-add">
          {w.addPerson}
        </Link>

        <SectionTitle>{w.vehicles}</SectionTitle>
        {vehicles.length === 0 ? (
          <Empty>{w.noVehicles}</Empty>
        ) : (
          <ListBox>
            {vehicles.map((v) => (
              <ListRow
                key={v.id}
                href={`/settings/people/vehicle/${v.id}`}
                title={
                  <>
                    {v.name}
                    {v.active ? null : <span className="tag tag-off">{w.off}</span>}
                  </>
                }
                note={[v.number, v.defaultDriver?.name].filter(Boolean).join(" · ") || undefined}
              />
            ))}
          </ListBox>
        )}
        <Link href="/settings/people/new?kind=vehicle" className="btn-big btn-sec people-add">
          {w.addVehicle}
        </Link>
      </PageBody>
    </>
  );
});
