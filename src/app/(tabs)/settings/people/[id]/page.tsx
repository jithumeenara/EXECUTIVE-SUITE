import { notFound } from "next/navigation";
import { z } from "zod";
import { signedIn } from "@/components/page-boundary";
import { Arrow } from "@/components/ui/icons";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import type { CurrentUser } from "@/lib/authz";
import { photoUrl } from "@/lib/people";
import { getMember, memberPhotoUrl } from "@/server/member";
import { may } from "@/lib/roles";
import { membersAmong } from "@/server/member-people";
import { todayKey } from "@/lib/time";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { mayAddLogins } from "@/lib/current-user";
import { officesFor } from "../offices";
import { eyesOf } from "@/server/private";
import { comingTrips } from "@/server/trips";
import Link from "next/link";
import { dmy } from "@/i18n/format";
import { isClearAfter } from "@/lib/chat-clear";
import { ClearForm } from "../../telegram/parts";
import { LoginPart } from "../../logins/login-part";
import { AddLoginTo, DeletePerson, EndLinkButton, PersonForm, SwitchButton } from "../forms";
import { Fold } from "../fold";
import "@/app/fund-settings.css";
import "@/app/people.css";
import "@/app/system.css";

export default signedIn(async function PersonPage({ params, user }: PageProps<"/settings/people/[id]"> & { user: CurrentUser }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const p = await prisma.person.findUnique({ where: { id }, include: { inChargeOf: { where: { endedAt: null }, select: { id: true } }, telegramLink: { select: { username: true, refusedAt: true, clearAfter: true } }, user: { select: { id: true, name: true, username: true, alertLabel: true, untilDay: true, addsPeople: true, addsLogins: true, addsMember: true, twoFactorEnabled: true, photoKey: true, photoAt: true } } } });
  if (!p || p.deletedAt) notFound();
  const ga = may(user.role, "accounts");
  const other = ga ? await prisma.person.findFirst({ where: { officeLeader: true, id: { not: p.id } }, select: { id: true, name: true } }) : null;
  const leadership = ga ? { on: p.officeLeader, other, telegram: !!p.telegramLink && !p.telegramLink.refusedAt } : undefined;
  // Nothing reaches a leader without a login or a Telegram link: said to everybody.
  const unreached = p.officeLeader && !p.userId && !(p.telegramLink && !p.telegramLink.refusedAt);
  const isMember = (await membersAmong(prisma, [p.id])).has(p.id);
  // A person with a login is switched off or deleted by the Global Admin, together with the login.
  const mine = p.userId === user.id;
  const mayEnd = !mine && (ga || !p.userId);
  const t = await getDictionary();
  const w = t.people;
  const coming = await comingTrips(p.id, new Date(), await eyesOf(user.id));
  const bases = await officesFor(t, ga);
  const until = p.untilDay?.toISOString().slice(0, 10) ?? "";
  return (
    <>
      <PageHeader title={p.name} leading={<BackLink href="/settings/people" label={t.common.back} />} />
      <PageBody>
        {p.active ? null : <p className="tag tag-off people-off">{w.off}</p>}
        {p.officeLeader ? <p className="tag people-off">{w.officeLeader}</p> : null}
        {unreached ? <Note>{w.leaderUnreached}</Note> : null}
        {coming.length ? (
          <>
            <SectionTitle>{w.comingTrips}</SectionTitle>
            {p.active ? null : <p className="trip-warn is-red">{w.comingOff}</p>}
            <div className="list-box small-rows people-coming">
              {coming.map((c) => (
                <Link key={c.id} href={`/programmes/${c.id}?tab=travel`} className="list-row press">
                  <span>
                    {c.title}
                    <small>
                      {dmy(c.date)} · {c.as.map((x) => w.comingAs[x]).join(", ")}
                    </small>
                  </span>
                  <Arrow />
                </Link>
              ))}
            </div>
          </>
        ) : null}
        {isMember ? (
          <ListBox className="mb-[14px]">
            <ListRow href="/settings/member" icon="profile" tone="blue" title={t.member.title} note={w.memberThere} />
          </ListBox>
        ) : null}
        <PersonForm key={`${p.inChargeOf.map((b) => b.id).join()} ${p.officeLeader} ${isMember}`} ga={ga} leadership={leadership} bases={bases} today={todayKey()} person={{ id: p.id, name: p.name, phone: openField(p.phoneSealed, FIELD.personPhone) ?? "", photo: photoUrl(p, memberPhotoUrl(await getMember())), mayPhoto: !p.userId || (ga && p.user?.alertLabel !== "executive"), drives: p.role === "driver", ownStaff: p.ownStaff, designation: p.designation ?? "", standIn: p.standIn, until, licence: openField(p.licenceSealed, FIELD.licence) ?? "", licenceUntil: p.licenceUntil?.toISOString().slice(0, 10) ?? "", base: p.baseId ?? "", inCharge: p.inChargeOf.map((b) => b.id), version: p.version, login: !!p.userId, isMember, notMember: ga && p.isMember === false }} />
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
                <ClearForm key={p.telegramLink.clearAfter} after={isClearAfter(p.telegramLink.clearAfter) ? p.telegramLink.clearAfter : "never"} personId={p.id} />
                <EndLinkButton id={p.id} />
              </>
            ) : (
              <Note>{w.telegramNone}</Note>
            )}
          </>
        ) : null}
        {ga && p.active && p.user && !mine && p.user.alertLabel !== "executive" ? <LoginPart login={p.user} personUntil={until} /> : null}
        {mayAddLogins(user) && p.active && !p.user && !isMember ? (
          // Remounted when they become a driver or stop being one: the alerts chosen first follow it.
          <Fold key={p.role} title={t.logins.add}>
            <AddLoginTo id={p.id} drives={p.role === "driver"} ga={ga} />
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
