import { signedIn } from "@/components/page-boundary";
import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { Panels } from "@/components/ui/panels";
import { BackLink, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { dmy, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import type { CurrentUser } from "@/lib/authz";
import { ALERT_KEYS } from "@/lib/alerts";
import { prisma } from "@/lib/db";
import { may } from "@/lib/roles";
import { fyOf, rupees } from "@/lib/fund-sums";
import { houseOf } from "@/lib/term";
import { todayKey } from "@/lib/time";
import { getMember } from "@/server/member";
import { getBases } from "@/server/stays";
import { SignOutButton } from "./sign-out-button";
import { fundList } from "./funds/summary";
import "@/app/fund-settings.css";

// Settings (fund-11): member, funds, works, people. Phase 6 added the funds, work setup and election period.
// The Global Admin part is shown only to the Global Admin; its pages refuse everybody else too.
export default signedIn(async function SettingsPage({ user, searchParams }: PageProps<"/settings"> & { user: CurrentUser }) {
  const { tab } = await searchParams;
  const t = await getDictionary();
  const s = t.settings;
  const linked = await prisma.telegramLink.count({ where: { userId: user.id } });
  const [member, bases] = await Promise.all([getMember(), getBases()]);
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
  const office = (
    <>
        <SectionTitle>{s.member}</SectionTitle>
        <ListBox spaced>
          <ListRow href="/settings/member" icon="profile" tone="blue" title={s.memberRow} note={member ? `${t.member.titles[houseOf(member.post)]} · ${dmy(member.from)} – ${dmy(member.to)}` : s.notSet} />
          <ListRow href="/settings/bases" icon="home" tone="blue" title={t.stay.basesRow} note={bases?.home || bases?.office ? [bases.home?.name, bases.office?.name].filter(Boolean).join(" · ") : s.notSet} />
          <ListRow href="/settings/election" icon="ballot" tone="blue" title={f.election} note={election ? `${dmy(key(election.fromDay))} – ${dmy(key(election.toDay))}` : f.electionNone} />
        </ListBox>

        <SectionTitle>{s.people}</SectionTitle>
        <ListBox spaced>
          <ListRow href="/settings/people" icon="people" tone="violet" title={s.people} note={fmt(s.peopleCount, { n: peopleN, m: vehiclesN })} />
        </ListBox>

    </>
  );
  const money = (
    <>
        <SectionTitle>{f.funds}</SectionTitle>
        {funds.length > 0 ? (
          <ListBox spaced>
            {funds.map((x) => (
              <ListRow
                key={x.id}
                href={`/settings/funds/${x.id}`} icon="fund" tone="green"
                title={
                  <>
                    {x.name}
                    {x.active ? null : <span className="tag tag-off">{f.off}</span>}
                  </>
                }
                note={x.amount === null ? f.fundsNoteNone : fmt(f.fundsNote, { period: x.period || f.wholeTerm, amount: rupees(x.amount), earlier: rupees(x.earlier) })}
              />
            ))}
          </ListBox>
        ) : null}
        <Link href="/settings/funds/new" className="fs-add">
          <Icon name="add" /> {f.addFund}
        </Link>

        <SectionTitle>{f.work}</SectionTitle>
        <ListBox spaced>
          <ListRow href={categoriesHref} icon="category" tone="yellow" title={f.categories} note={fmt(f.count, { n: categoriesN })} />
          <ListRow href="/settings/stages" icon="stages" tone="yellow" title={f.stages} note={fmt(f.count, { n: stagesN })} />
          <ListRow href="/settings/officers" icon="officer" tone="yellow" title={f.officers} note={fmt(f.count, { n: officersN })} />
        </ListBox>

    </>
  );
  const mine = (
        <ListBox spaced>
          <ListRow href="/settings/telegram" icon="telegram" tone="blue" title={t.myAlerts.title} note={linked ? s.telegramOn : s.telegramNone} />
          <ListRow href="/settings/security" icon="shield" tone="green" title={t.security.title} note={t.security.rowNote} />
          <SignOutButton />
        </ListBox>
  );
  const admin = (
    <>
    <SectionTitle>{s.gaOnly}</SectionTitle>
            <ListBox spaced>
              <ListRow href="/settings/alerts" icon="bell" tone="red" title={s.alerts} note={fmt(s.alertsCount, { n: ALERT_KEYS.length })} />
              <ListRow href="/settings/logins" icon="key" tone="yellow" title={s.logins} note={fmt(s.loginsCount, { n: logins })} />
              <ListRow href="/settings/history" icon="history" tone="violet" title={s.history} note={s.historyNote} />
              <ListRow href="/settings/system" icon="system" tone="grey" title={t.system.row} note={t.system.rowNote} />
            </ListBox>
    </>
  );
  return (
    <>
      <PageHeader title={s.title} leading={<BackLink href="/more" label={t.common.back} />} />
      <PageBody>
        <Panels
          label={s.title}
          first={typeof tab === "string" ? tab : undefined}
          panels={[
            { key: "office", label: s.tabOffice, content: office },
            { key: "funds", label: s.tabFunds, content: money },
            { key: "mine", label: s.tabMine, content: mine },
            ...(ga ? [{ key: "admin", label: s.tabAdmin, content: admin }] : []),
          ]}
        />
      </PageBody>
    </>
  );
});
