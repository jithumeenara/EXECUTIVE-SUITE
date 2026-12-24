import { signedIn } from "@/components/page-boundary";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { dmy, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { ALERT_KEYS } from "@/lib/alerts";
import { prisma } from "@/lib/db";
import { may } from "@/lib/roles";
import { houseOf } from "@/lib/term";
import { getMember } from "@/server/member";
import { SignOutButton } from "./sign-out-button";

// Settings (fund-11). The parts for funds, works, stages and officers come with phases 6 and 7.
// The Global Admin part is shown only to the Global Admin; its pages refuse everybody else too.
export default signedIn(async function SettingsPage({ user }) {
  const t = await getDictionary();
  const s = t.settings;
  const member = await getMember();
  const ga = may(user.role, "accounts");
  const logins = ga ? await prisma.user.count() : 0;
  const [peopleN, vehiclesN] = await Promise.all([prisma.person.count({ where: { active: true } }), prisma.vehicle.count({ where: { active: true } })]);
  return (
    <>
      <PageHeader title={s.title} leading={<BackLink href="/more" label={t.common.back} />} />
      <PageBody>
        <SectionTitle>{s.member}</SectionTitle>
        <ListBox>
          <ListRow href="/settings/member" title={s.memberRow} note={member ? `${t.member.titles[houseOf(member.post)]} · ${dmy(member.from)} – ${dmy(member.to)}` : s.notSet} />
        </ListBox>

        <SectionTitle>{s.people}</SectionTitle>
        <ListBox>
          <ListRow href="/settings/people" title={s.people} note={fmt(s.peopleCount, { n: peopleN, m: vehiclesN })} />
        </ListBox>

        <SectionTitle>{s.mine}</SectionTitle>
        <ListBox>
          <ListRow href="/settings/password" title={s.password} note={s.passwordNote} />
          <SignOutButton />
        </ListBox>

        {ga ? (
          <>
            <SectionTitle>{s.gaOnly}</SectionTitle>
            <ListBox>
              <ListRow href="/settings/alerts" title={s.alerts} note={fmt(s.alertsCount, { n: ALERT_KEYS.length })} />
              <ListRow href="/settings/logins" title={s.logins} note={fmt(s.loginsCount, { n: logins })} />
              <ListRow href="/settings/history" title={s.history} note={s.historyNote} />
              <ListRow href="/settings/system" title={t.system.row} note={t.system.rowNote} />
            </ListBox>
          </>
        ) : null}
      </PageBody>
    </>
  );
});
