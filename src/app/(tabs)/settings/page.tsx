import { signedIn } from "@/components/page-boundary";
import Link from "next/link";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { dmy, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { ALERT_KEYS } from "@/lib/alerts";
import { prisma } from "@/lib/db";
import { may } from "@/lib/roles";
import { fyOf, rupees } from "@/lib/fund-sums";
import { houseOf } from "@/lib/term";
import { todayKey } from "@/lib/time";
import { getMember } from "@/server/member";
import { SignOutButton } from "./sign-out-button";
import { fundList } from "./funds/summary";
import "@/app/fund-settings.css";

// Settings (fund-11): member, funds, works, people. Phase 6 added the funds, work setup and election period.
// The Global Admin part is shown only to the Global Admin; its pages refuse everybody else too.
export default signedIn(async function SettingsPage({ user }) {
  const t = await getDictionary();
  const s = t.settings;
  const linked = await prisma.telegramLink.count({ where: { userId: user.id } });
  const member = await getMember();
  const ga = may(user.role, "accounts");
  const logins = ga ? await prisma.user.count() : 0;
  const today = todayKey();
  const [peopleN, vehiclesN, funds, election, categoriesN, stagesN, officersN] = await Promise.all([
    prisma.person.count({ where: { active: true } }),
    prisma.vehicle.count({ where: { active: true } }),
    fundList(fyOf(today)),
    prisma.electionPeriod.findFirst({ where: { toDay: { gte: new Date(`${today}T00:00:00Z`) } }, orderBy: { fromDay: "asc" }, select: { fromDay: true, toDay: true } }),
    prisma.fundCategory.count(),
    prisma.workStage.count(),
    prisma.officer.count(),
  ]);
  const f = t.fundSet;
  const key = (d: Date) => d.toISOString().slice(0, 10);
  const activeFunds = funds.filter((x) => x.active);
  const categoriesHref = activeFunds.length === 1 ? `/settings/funds/${activeFunds[0].id}/categories` : "/settings/funds";
  return (
    <>
      <PageHeader title={s.title} leading={<BackLink href="/more" label={t.common.back} />} />
      <PageBody>
        <SectionTitle>{s.member}</SectionTitle>
        <ListBox>
          <ListRow href="/settings/member" title={s.memberRow} note={member ? `${t.member.titles[houseOf(member.post)]} · ${dmy(member.from)} – ${dmy(member.to)}` : s.notSet} />
          <ListRow href="/settings/election" title={f.election} note={election ? `${dmy(key(election.fromDay))} – ${dmy(key(election.toDay))}` : f.electionNone} />
        </ListBox>

        <SectionTitle>{f.funds}</SectionTitle>
        {funds.length > 0 ? (
          <ListBox>
            {funds.map((x) => (
              <ListRow
                key={x.id}
                href={`/settings/funds/${x.id}`}
                title={
                  <>
                    {x.name}
                    {x.active ? null : <span className="tag tag-off">{f.off}</span>}
                  </>
                }
                note={x.year === null ? f.fundsNoteNone : fmt(f.fundsNote, { amount: rupees(x.year), earlier: rupees(x.earlier) })}
              />
            ))}
          </ListBox>
        ) : null}
        <Link href="/settings/funds/new" className="fs-add">
          + {f.addFund}
        </Link>

        <SectionTitle>{f.work}</SectionTitle>
        <ListBox>
          <ListRow href={categoriesHref} title={f.categories} note={fmt(f.count, { n: categoriesN })} />
          <ListRow href="/settings/stages" title={f.stages} note={fmt(f.count, { n: stagesN })} />
          <ListRow href="/settings/officers" title={f.officers} note={fmt(f.count, { n: officersN })} />
        </ListBox>

        <SectionTitle>{s.people}</SectionTitle>
        <ListBox>
          <ListRow href="/settings/people" title={s.people} note={fmt(s.peopleCount, { n: peopleN, m: vehiclesN })} />
        </ListBox>

        <SectionTitle>{s.mine}</SectionTitle>
        <ListBox>
          <ListRow href="/settings/telegram" title={t.myAlerts.title} note={linked ? s.telegramOn : s.telegramNone} />
          <ListRow href="/settings/security" title={t.security.title} note={t.security.rowNote} />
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
