import Link from "next/link";
import { signedIn } from "@/components/page-boundary";
import { Icon } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Empty, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/authz";
import { mayAddPeople } from "@/lib/current-user";
import { photoUrl } from "@/lib/people";
import { getMember, memberPhotoUrl } from "@/server/member";
import { personNote } from "@/lib/person-note";
import { may } from "@/lib/roles";
import { fmt } from "@/i18n/format";
import { todayKey } from "@/lib/time";
import { deviceCounts } from "@/server/devices";
import { SettingsMenus } from "../menus";
import { ValidTag } from "./valid-tag";
import "@/app/people.css";

const dayOf = (d: Date | null) => d?.toISOString().slice(0, 10) ?? "";

// One list of people, with or without a login, and the vehicles: every office login. The Global Admin
// also sees the logins that belong to nobody in the list (their own, and ones made before).
export default signedIn(async function PeoplePage({ user }: { user: CurrentUser }) {
  const t = await getDictionary();
  const w = t.people;
  const ga = may(user.role, "accounts");
  const today = todayKey();
  const memberPhoto = memberPhotoUrl(await getMember());
  // On how many devices each login is signed in: for the Global Admin only.
  const devices = ga ? await deviceCounts() : null;
  const onDevices = (id: string | null) => {
    const n = id ? devices?.get(id) : 0;
    return n ? <span className="tag">{n === 1 ? t.logins.deviceOne : fmt(t.logins.deviceMany, { n })}</span> : null;
  };
  const [people, vehicles, logins] = await Promise.all([
    prisma.person.findMany({ where: { deletedAt: null }, orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true, role: true, active: true, ownStaff: true, designation: true, standIn: true, untilDay: true, licenceUntil: true, inChargeOf: { where: { endedAt: null }, orderBy: { createdAt: "asc" }, select: { kind: true, label: true } }, base: { select: { kind: true, label: true } }, officeLeader: true, userId: true, photoKey: true, photoAt: true, user: { select: { photoKey: true, photoAt: true, alertLabel: true } } } }),
    prisma.vehicle.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true, number: true, active: true, photoKey: true, photoAt: true, offices: { where: { base: { endedAt: null } }, select: { base: { select: { kind: true, label: true } } } }, papers: { where: { validUntil: { not: null } }, select: { validUntil: true } }, defaultDriver: { select: { name: true } } } }),
    ga ? prisma.user.findMany({ where: { deletedAt: null, person: null }, orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true, username: true, role: true, active: true, alertLabel: true } }) : [],
  ]);
  const baseName = (b: { kind: string; label: string }) => b.label || t.stay.kinds[b.kind === "home" ? "home" : "office"];
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href="/settings" label={t.common.back} />}>
        <SettingsMenus t={t} current="people" ga={ga} />
      </PageHeader>
      <PageBody>
        <SectionTitle>{w.people}</SectionTitle>
        {people.length === 0 ? (
          <Empty>{w.noPeople}</Empty>
        ) : (
          <ListBox spaced>
            {people.map((p) => (
              <ListRow
                key={p.id}
                href={`/settings/people/${p.id}`} photo={photoUrl(p, memberPhoto)} icon={p.role === "driver" ? "car" : "profile"} tone="violet"
                title={
                  <>
                    {p.name}
                    {p.userId ? <span className="tag">{w.hasLogin}</span> : null}
                    {onDevices(p.userId)}
                    {p.officeLeader ? <span className="tag">{w.officeLeader}</span> : null}
                    {p.active ? <ValidTag w={w} name={w.licenceShort} until={dayOf(p.licenceUntil)} today={today} /> : <span className="tag tag-off">{w.off}</span>}
                  </>
                }
                note={personNote(w, { ...p, until: p.untilDay?.toISOString().slice(0, 10) ?? null, office: p.base ? baseName(p.base) : null, inCharge: p.inChargeOf.map(baseName) })}
              />
            ))}
          </ListBox>
        )}
        {mayAddPeople(user) ? (
          <Link href="/settings/people/new?kind=person" className="btn-big btn-sec people-add">
            <Icon name="add" /> {w.addPerson}
          </Link>
        ) : null}

        {logins.length ? (
          <>
            <SectionTitle>{w.otherLogins}</SectionTitle>
            <ListBox spaced>
              {logins.map((p) => (
                <ListRow
                  key={p.id}
                  href={p.id === user.id ? "/settings/password" : p.alertLabel === "executive" ? "/settings/member" : `/settings/logins/${p.id}`} icon="key" tone="yellow"
                  title={
                    <>
                      {p.name}
                      {p.role === "superadmin" ? <span className="tag tag-key">{t.logins.ga}</span> : null}
                      {onDevices(p.id)}
                      {p.active ? null : <span className="tag tag-off">{w.off}</span>}
                    </>
                  }
                  note={p.id === user.id ? `${p.username} · ${t.logins.you}` : p.username}
                />
              ))}
            </ListBox>
          </>
        ) : null}

        <SectionTitle>{w.vehicles}</SectionTitle>
        {vehicles.length === 0 ? (
          <Empty>{w.noVehicles}</Empty>
        ) : (
          <ListBox spaced>
            {vehicles.map((v) => (
              <ListRow
                key={v.id}
                href={`/settings/people/vehicle/${v.id}`} photo={v.photoKey ? `/api/vehicle-photo/${v.id}?v=${v.photoAt?.getTime() ?? 0}` : null} icon="car" tone="blue"
                title={
                  <>
                    {v.name}
                    {v.active ? <ValidTag w={w} name={w.papersShort} until={v.papers.map((x) => dayOf(x.validUntil)).sort()[0]} today={today} /> : <span className="tag tag-off">{w.off}</span>}
                  </>
                }
                note={[v.number, v.defaultDriver?.name, ...v.offices.map((o) => baseName(o.base))].filter(Boolean).join(" · ") || undefined}
              />
            ))}
          </ListBox>
        )}
        <Link href="/settings/people/new?kind=vehicle" className="btn-big btn-sec people-add">
          <Icon name="add" /> {w.addVehicle}
        </Link>
      </PageBody>
    </>
  );
});
