import { notFound } from "next/navigation";
import { z } from "zod";
import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import type { CurrentUser } from "@/lib/authz";
import { photoUrl } from "@/lib/people";
import { getMember, memberPhotoUrl } from "@/server/member";
import { may } from "@/lib/roles";
import { todayKey } from "@/lib/time";
import { getBases } from "@/server/stays";
import { LoginPart } from "../../logins/login-part";
import { AddLoginTo, DeletePerson, EndLinkButton, PersonForm, SwitchButton } from "../forms";
import { Fold } from "../fold";
import "@/app/fund-settings.css";
import "@/app/people.css";
import "@/app/system.css";

export default signedIn(async function PersonPage({ params, user }: PageProps<"/settings/people/[id]"> & { user: CurrentUser }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const p = await prisma.person.findUnique({ where: { id }, include: { telegramLink: { select: { username: true, refusedAt: true } }, user: { select: { id: true, name: true, username: true, alertLabel: true, untilDay: true, photoKey: true, photoAt: true } } } });
  if (!p || p.deletedAt) notFound();
  const ga = may(user.role, "accounts");
  const taken = ga && !p.user && (await prisma.user.count({ where: { alertLabel: "executive" } })) > 0;
  // A person with a login is switched off or deleted by the Global Admin, together with the login.
  const mine = p.userId === user.id;
  const mayEnd = !mine && (ga || !p.userId);
  const t = await getDictionary();
  const w = t.people;
  const bases = ((await getBases())?.list ?? []).map((b) => ({ id: b.id, name: b.label || t.stay.kinds[b.kind] }));
  return (
    <>
      <PageHeader title={p.name} leading={<BackLink href="/settings/people" label={t.common.back} />} />
      <PageBody>
        {p.active ? null : <p className="tag tag-off people-off">{w.off}</p>}
        <PersonForm bases={bases} today={todayKey()} person={{ id: p.id, name: p.name, phone: openField(p.phoneSealed, FIELD.personPhone) ?? "", photo: photoUrl(p, memberPhotoUrl(await getMember())), mayPhoto: !p.userId || (ga && p.user?.alertLabel !== "executive"), drives: p.role === "driver", ownStaff: p.ownStaff, designation: p.designation ?? "", standIn: p.standIn, until: p.untilDay?.toISOString().slice(0, 10) ?? "", licence: openField(p.licenceSealed, FIELD.licence) ?? "", licenceUntil: p.licenceUntil?.toISOString().slice(0, 10) ?? "", base: p.baseId ?? "", mainContact: p.mainContact, version: p.version }} />
        {p.active ? (
          <>
            <SectionTitle>{w.telegram}</SectionTitle>
            {p.userId ? (
              <Note>{w.telegramLogin}</Note>
            ) : p.telegramLink ? (
              <>
                <p className="sys-state">
                  <b>{p.telegramLink.refusedAt ? w.telegramRefused : w.telegramOn}</b>
                  {p.telegramLink.username ? <small>@{p.telegramLink.username}</small> : null}
                </p>
                <EndLinkButton id={p.id} />
              </>
            ) : (
              <Note>{w.telegramNone}</Note>
            )}
          </>
        ) : null}
        {ga && p.active && p.user && !mine ? <LoginPart login={p.user} /> : null}
        {ga && p.active && !p.user ? (
          <Fold title={t.logins.add}>
            <AddLoginTo id={p.id} today={todayKey()} executiveTaken={taken} />
          </Fold>
        ) : null}
        {mayEnd ? (
          <>
            <SectionTitle>{p.active ? w.switchOff : w.switchOn}</SectionTitle>
            <Note>{p.userId ? w.offNoteLogin : w.offNote}</Note>
            <div className="people-switch">
              <SwitchButton kind="person" id={p.id} active={p.active} />
            </div>
            <DeletePerson id={p.id} name={p.name} version={p.version} login={!!p.userId} />
          </>
        ) : p.userId && !mine ? (
          <Note>{w.loginFixedNote}</Note>
        ) : null}
      </PageBody>
    </>
  );
});
