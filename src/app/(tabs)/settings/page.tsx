import { SettingsMenus, type SettingsMenu } from "./menus";
import { signedIn } from "@/components/page-boundary";
import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { dmy, fmt } from "@/i18n/format";
import { getDictionary, getLocale } from "@/i18n/server";
import type { CurrentUser } from "@/lib/authz";
import { ALERT_KEYS } from "@/lib/alerts";
import { prisma } from "@/lib/db";
import { clipOf } from "@/lib/mascot-voice";
import { may } from "@/lib/roles";
import { fyOf, rupees } from "@/lib/fund-sums";
import { houseOf } from "@/lib/term";
import { todayKey } from "@/lib/time";
import { homeViewOf } from "@/server/home-view";
import { mascotLogins, mascotOf } from "@/server/mascot";
import { getMember } from "@/server/member";
import { getBases } from "@/server/stays";
import { InstallRow } from "@/components/install-app";
import { SignOutButton } from "./sign-out-button";
import { HomePicker } from "./home-picker";
import { MascotPicker } from "./mascot-picker";
import { ThemePicker } from "./theme-picker";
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
  const today = todayKey();
  const [peopleN, vehiclesN, funds, election, categoriesN, stagesN, officersN] = await Promise.all([
    prisma.person.count({ where: { active: true } }),
    prisma.vehicle.count({ where: { active: true } }),
    fundList(fyOf(today)),
    prisma.electionPeriod.findFirst({ where: { toDay: { gte: new Date(`${today}T00:00:00Z`) } }, orderBy: { fromDay: "asc" }, select: { fromDay: true, toDay: true } }),
    prisma.fundCategory.count({ where: { fund: { removedAt: null } } }),
    prisma.workStage.count({ where: { removedAt: null } }),
    prisma.officer.count({ where: { removedAt: null } }),
  ]);
  const f = t.fundSet;
  const [mascot, squirrels] = await Promise.all([mascotOf(user.id), ga && tab === "admin" ? mascotLogins() : []]);
  const key = (d: Date) => d.toISOString().slice(0, 10);
  const activeFunds = funds.filter((x) => x.active);
  const categoriesHref = activeFunds.length === 1 ? `/settings/funds/${activeFunds[0].id}/categories` : "/settings/funds";
  const office = (
    <>
        <ListBox spaced>
          <ListRow href="/settings/member" icon="profile" tone="blue" title={member ? s.memberRow : t.member.add} note={member ? `${t.member.titles[houseOf(member.post)]} · ${dmy(member.from)} – ${dmy(member.to)}` : s.notSet} />
          <ListRow href="/settings/bases" icon="home" tone="blue" title={t.stay.basesRow} note={bases?.list.length ? bases.list.map((b) => b.label || t.stay.kinds[b.kind]).join(" · ") : s.notSet} />
          <ListRow href="/settings/kinds" icon="sparkle" tone="blue" title={t.kindSet.title} note={t.kindSet.rowNote} />
          <ListRow href="/settings/election" icon="ballot" tone="blue" title={f.election} note={election ? `${dmy(key(election.fromDay))} – ${dmy(key(election.toDay))}` : f.electionNone} />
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
        </ListBox>
  );
  const admin = (
    <>
    <Note>{s.gaNote}</Note>
            <ListBox spaced>
              <ListRow href="/settings/alerts" icon="bell" tone="red" title={s.alerts} note={fmt(s.alertsCount, { n: ALERT_KEYS.length })} />
              <ListRow href="/settings/history" icon="history" tone="violet" title={s.history} note={s.historyNote} />
              <ListRow href="/settings/privacy" icon="lock" tone="green" title={s.privacy} note={s.privacyNote} />
              <ListRow href="/settings/mascot" icon="sparkle" tone="red" title={t.mascot.who} note={fmt(t.mascot.whoRow, { n: squirrels.filter((l) => l.allowed).length, all: squirrels.length })} />
              <ListRow href="/settings/system" icon="system" tone="grey" title={t.system.row} note={t.system.rowNote} />
            </ListBox>
    </>
  );
  const parts = {
    office: { title: s.member, content: office },
    funds: { title: s.tabFunds, content: money },
    mine: { title: s.mine, content: mine },
    ...(ga ? { admin: { title: s.gaOnly, content: admin } } : {}),
  };
  const part = typeof tab === "string" && Object.hasOwn(parts, tab) ? parts[tab as keyof typeof parts] : undefined;
  if (part)
    return (
      <>
        <PageHeader title={part.title} leading={<BackLink href="/settings" label={t.common.back} />}>
          <SettingsMenus t={t} current={tab as SettingsMenu} ga={ga} />
        </PageHeader>
        <PageBody>{part.content}</PageBody>
      </>
    );
  return (
    <>
      <PageHeader title={s.title} leading={<BackLink href="/more" label={t.common.back} />} />
      <PageBody>
        <ListBox spaced>
          <ListRow href="/settings?tab=office" icon="profile" tone="blue" title={s.member} note={s.memberNote} />
          <ListRow href="/settings?tab=funds" icon="fund" tone="green" title={s.tabFunds} note={s.fundsNote} />
          <ListRow href="/settings/people" icon="people" tone="violet" title={s.people} note={fmt(s.peopleCount, { n: peopleN, m: vehiclesN })} />
          <ListRow href="/settings?tab=mine" icon="shield" tone="blue" title={s.mine} note={s.mineNote} />
          {ga ? <ListRow href="/settings?tab=admin" icon="key" tone="yellow" title={s.gaOnly} note={s.adminNote} /> : null}
        </ListBox>
        <SectionTitle>{s.theme}</SectionTitle>
        <ThemePicker />
        <Note>{s.themeNote}</Note>
        <SectionTitle>{t.dash.openWith}</SectionTitle>
        <HomePicker now={await homeViewOf(user.id)} />
        <Note>{t.dash.openWithNote}</Note>
        {mascot.may ? (
          <>
            <SectionTitle>{t.mascot.set}</SectionTitle>
            <MascotPicker on={mascot.on} sample={clipOf(t.mascotSay, t.mascotSay.taps.office[0]!, await getLocale(), "")} words={{ set: t.mascot.set, on: t.mascot.on, off: t.mascot.off, sound: t.mascot.sound, soundOn: t.mascot.soundOn, soundOff: t.mascot.soundOff, soundNote: t.mascot.soundNote, soundLost: t.mascot.soundLost }} />
            <Note>{t.mascot.note}</Note>
          </>
        ) : null}
        <InstallRow />
        <div className="set-out">
          <ListBox spaced>
            <SignOutButton />
          </ListBox>
        </div>
      </PageBody>
    </>
  );
});
