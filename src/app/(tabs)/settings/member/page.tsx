import { io } from "next/cache";
import { signedIn } from "@/components/page-boundary";
import { UploadSheet } from "@/components/upload-sheet";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { submitMemberPhoto } from "@/app/(tabs)/profile/actions";
import { mayAddMemberLogin, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { may } from "@/lib/roles";
import { todayKey } from "@/lib/time";
import { getMember, memberPhotoUrl } from "@/server/member";
import { memberRows } from "@/server/member-people";
import { MemberLoginForm, SwitchLogin, UseForMember } from "../logins/forms";
import { LoginPart } from "../logins/login-part";
import { MemberForm } from "./member-form";
import "@/app/fund-settings.css";
import "@/app/people.css";
import "@/app/system.css";

// Settings → the member (the owner's word: Executive): name, post, term, photo and, for the Global Admin,
// their login. The only place where these are typed; the profile shows them (DECISIONS 118).
export default signedIn(async function MemberPage({ searchParams, user }: PageProps<"/settings/member"> & { user: CurrentUser }) {
  await io();
  const t = await getDictionary();
  const first = (await searchParams).first === "1";
  const member = await getMember();
  const photo = memberPhotoUrl(member);
  return (
    <>
      <PageHeader title={member ? t.member.title : t.member.add} leading={<BackLink href={first ? "/setup" : "/settings?tab=office"} label={t.common.back} />} />
      <PageBody>
        <MemberForm member={member} today={todayKey()} next={first ? "/" : "/settings?tab=office"} />
        {member ? (
          <>
            <SectionTitle>{t.people.photo}</SectionTitle>
            <div className="member-photo">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- served by our own signed-in route, not optimised
                <img src={photo} alt={fmt(t.profile.photoLater, { name: member.name })} className="person-face" width={96} height={96} />
              ) : null}
              <UploadSheet
                action={submitMemberPhoto}
                values={{}}
                accept="image/jpeg,image/png,image/webp"
                title={photo ? t.profile.changePhoto : t.profile.addPhoto}
                hint={t.profile.photoHint}
                submit={t.profile.upload}
                working={t.profile.uploading}
                close={t.profile.close}
                opener={photo ? t.profile.changePhoto : t.profile.addPhoto}
                openerClass="btn-big btn-sec press"
              />
            </div>
          </>
        ) : null}
        {mayAddMemberLogin(user) ? member ? <MemberLogin ga={may(user.role, "accounts")} /> : <Note>{t.logins.memberAfter}</Note> : null}
      </PageBody>
    </>
  );
});

/** Their login: made here by whoever may; changed and taken away by the Global Admin only (the page checks). */
async function MemberLogin({ ga }: { ga: boolean }) {
  const w = (await getDictionary()).logins;
  const login = await prisma.user.findFirst({ where: { alertLabel: "executive", deletedAt: null }, select: { id: true, name: true, username: true, alertLabel: true, untilDay: true, active: true, addsPeople: true, addsLogins: true, addsMember: true, twoFactorEnabled: true } });
  if (login && !ga) return null;
  if (login)
    return (
      <>
        {login.active ? null : <p className="tag tag-off people-off">{w.off}</p>}
        <LoginPart login={login} member />
        <SectionTitle>{login.active ? w.switchOff : w.switchOn}</SectionTitle>
        <Note>{w.offNote}</Note>
        <div className="people-switch">
          <SwitchLogin id={login.id} active={login.active} />
        </div>
      </>
    );
  // They stand in the list with a login that gets other alerts: one login is enough.
  const other = (await memberRows(prisma)).find((p) => p.user?.active)?.user;
  if (other && !ga) return null;
  return (
    <>
      <SectionTitle>{w.one}</SectionTitle>
      <Note>{other ? fmt(w.memberHas, { username: other.username ?? "" }) : w.memberLead}</Note>
      {other ? <UseForMember id={other.id} label={other.alertLabel} /> : <MemberLoginForm />}
    </>
  );
}
