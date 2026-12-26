import "@/app/profile.css";
import { redirect } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { ProfileCover } from "@/components/profile-cover";
import { ProfileTabs } from "@/components/profile-tabs";
import { initials } from "@/lib/initials";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { UploadSheet } from "@/components/upload-sheet";
import { dmy, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { istDateKey } from "@/lib/time";
import { isMemberLogin } from "@/server/member";
import { submitOwnPhoto } from "../actions";
import { NameForm } from "./name-form";

// The profile of the person signed in (DECISIONS 25): photo, name, user name, and the ways to their
// own Telegram, alerts and password. Everything is read for the login of the session only.
export default signedIn(async function MyProfilePage({ user }) {
  // The member has one profile: the member's.
  if (await isMemberLogin(user.id)) redirect("/profile");
  const t = await getDictionary();
  const p = t.profile;
  const me = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { createdAt: true, photoKey: true, photoAt: true, telegramLink: { select: { id: true } } } });
  return (
    <>
      <PageHeader title={t.more.profile} leading={<BackLink href="/more" label={t.common.back} />}>
        <ProfileTabs t={t} current="me" />
      </PageHeader>
      <PageBody>
        <div className="profile-wrap">
          <div className="profile-top">
            <ProfileCover />
            {me.photoKey ? (
              // eslint-disable-next-line @next/next/no-img-element -- served by our own signed-in route, not optimised
              <img className="profile-photo is-img" src={`/api/my-photo?v=${me.photoAt?.getTime() ?? 0}`} alt={fmt(p.photoLater, { name: user.name })} width={128} height={128} />
            ) : (
              <div className="profile-photo" role="img" aria-label={fmt(p.photoLater, { name: user.name })}>
                {initials(user.name)}
              </div>
            )}
            <UploadSheet
              action={submitOwnPhoto}
              values={{}}
              accept="image/jpeg,image/png,image/webp"
              title={me.photoKey ? p.changePhoto : p.addPhoto}
              hint={p.photoHint}
              submit={p.upload}
              working={p.uploading}
              close={p.close}
              opener={me.photoKey ? p.changePhoto : p.addPhoto}
              openerClass="profile-photo-btn press"
            />
            <h2>{user.name}</h2>
            <p>{user.role === "superadmin" ? t.logins.ga : t.logins.office}</p>
            <p>
              {t.logins.username}: {user.username}
            </p>
            <p>{fmt(t.logins.since, { date: dmy(istDateKey(me.createdAt)) })}</p>
          </div>
          <NameForm name={user.name} />
          <SectionTitle>{t.settings.mine}</SectionTitle>
          <ListBox spaced>
            <ListRow href="/settings/telegram" icon="telegram" tone="blue" title={t.myAlerts.title} note={me.telegramLink ? t.settings.telegramOn : t.settings.telegramNone} />
            <ListRow href="/settings/security" icon="shield" tone="green" title={t.security.title} note={t.security.rowNote} />
          </ListBox>
        </div>
      </PageBody>
    </>
  );
});
