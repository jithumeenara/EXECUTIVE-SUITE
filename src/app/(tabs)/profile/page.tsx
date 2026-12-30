import { kindName as nameOfKind } from "@/lib/kinds";
import { io } from "next/cache";
import Link from "next/link";
import "@/app/profile.css";
import { ProfileCover } from "@/components/profile-cover";
import { ProfileTabs } from "@/components/profile-tabs";
import { initials } from "@/lib/initials";
import { Icon } from "@/components/ui/icons";
import { signedIn } from "@/components/page-boundary";
import { ListBox } from "@/components/ui/list-box";
import { Empty, BackLink, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { Tabs } from "@/components/ui/tabs";
import { UploadSheet } from "@/components/upload-sheet";
import { dmy, fmt, spanText } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { fyEnd, fyLabel, fyOf, fyStart, rupees } from "@/lib/fund-sums";
import type { CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { hides } from "@/lib/private";
import { asksState, houseOf, termLeft } from "@/lib/term";
import { istDateKey, istDayRange, todayKey } from "@/lib/time";
import { allFundsTotals, type FundTotals } from "@/server/funds";
import { getMember } from "@/server/member";
import { eyesOf } from "@/server/private";
import { submitMemberPhoto } from "./actions";

// പ്രൊഫൈൽ (app-09, app-10; DECISIONS 9): every office login sees it, and may change the member's
// photo (REBUILD.md 14). Without a photo the large round slot shows the initials.
export default signedIn(async function ProfilePage({ user, searchParams }: PageProps<"/profile"> & { user: CurrentUser }) {
  await io();
  const t = await getDictionary();
  const p = t.profile;
  const member = await getMember();
  const back = <BackLink href="/more" label={t.common.back} />;
  if (!member) {
    return (
      <>
        <PageHeader title={t.more.profile} leading={back}>
          <ProfileTabs t={t} current="member" />
        </PageHeader>
        <PageBody>
          <Empty>{p.noMember}</Empty>
          <p style={{ textAlign: "center" }}>
            <Link href="/setup" className="profile-map">
              {p.openSetup}
            </Link>
          </p>
        </PageBody>
      </>
    );
  }

  const tab = (await searchParams).tab === "year" ? "year" : "term";
  const today = todayKey();
  const fy = fyOf(today);
  // The period, clipped to today: nothing in the future is ever counted.
  const from = tab === "year" ? fyStart(fy) : member.from;
  const rawTo = tab === "year" ? fyEnd(fy) : member.to;
  const to = rawTo < today ? rawTo : today;
  const started = from <= to;

  const eyes = await eyesOf(user.id);
  const [rows, latest, totals] = await Promise.all([
    started
      ? prisma.programme.findMany({
          where: { status: "attended", OR: [{ invitation: null }, { invitation: "accepted" }], startsAt: { gte: istDayRange(from).start, lt: istDayRange(to).end } },
          select: { kind: true, placeId: true },
        })
      : Promise.resolve([]),
    started
      ? prisma.programme.findMany({
          where: { status: "attended", OR: [{ invitation: null }, { invitation: "accepted" }], startsAt: { gte: istDayRange(from).start, lt: istDayRange(to).end } },
          select: { id: true, title: true, kind: true, startsAt: true },
          orderBy: { startsAt: "desc" },
          take: 5,
        })
      : Promise.resolve([]),
    allFundsTotals({ from: member.from, to: member.to }, today, fy),
  ]);

  const kinds = new Map<string, number>();
  for (const r of rows) kinds.set(r.kind, (kinds.get(r.kind) ?? 0) + 1);
  const places = new Set(rows.flatMap((r) => (r.placeId ? [r.placeId] : []))).size;
  const kindName = (k: string) => nameOfKind(t, k);

  const left = termLeft(member.to, today);
  const f: FundTotals = tab === "year" ? totals.year : totals.term;
  const hasFund = totals.funds > 0;
  const denom = f.limit ?? f.spent + f.needed;
  const pct = (n: number) => (denom > 0 ? Math.max(0, Math.min(100, (n / denom) * 100)) : 0);
  const spentPct = pct(f.spent);
  const neededPct = Math.min(pct(f.needed), 100 - spentPct);

  return (
    <>
      <PageHeader title={t.more.profile} leading={back}>
        <ProfileTabs t={t} current="member" />
      </PageHeader>
      <PageBody>
        <div className="profile-wrap">
          <div className="profile-top">
            <ProfileCover />
            {member.photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- served by our own signed-in route, not optimised
              <img className="profile-photo is-img" src={`/api/member-photo?v=${member.photo}`} alt={fmt(p.photoLater, { name: member.name })} width={128} height={128} />
            ) : (
              <div className="profile-photo" role="img" aria-label={fmt(p.photoLater, { name: member.name })}>
                {initials(member.name)}
              </div>
            )}
            <UploadSheet
              action={submitMemberPhoto}
              values={{}}
              accept="image/jpeg,image/png,image/webp"
              title={member.photo ? p.changePhoto : p.addPhoto}
              hint={p.photoHint}
              submit={p.upload}
              working={p.uploading}
              close={p.close}
              opener={member.photo ? p.changePhoto : p.addPhoto}
              openerClass="profile-photo-btn press"
            />
            <h2>{member.name}</h2>
            {member.designation ? <p>{member.designation}</p> : null}
            <p>{t.member.titles[houseOf(member.post)]}</p>
            <p>
              {asksState(member.post) ? t.member.state : t.member.constituency}: {member.seat}
            </p>
            <p>
              {dmy(member.from)} – {dmy(member.to)}
              {left ? ` · ${spanText(left, t.units)} ${t.fund.left}` : ""}
            </p>
            <Link href="/settings/member" className="icon-btn profile-edit press" aria-label={p.edit} title={p.edit}>
              <Icon name="edit" />
            </Link>
          </div>

          <Tabs
            label={p.tabs}
            current={tab}
            tabs={[
              { key: "term", label: p.term, href: "/profile?tab=term" },
              { key: "year", label: fyLabel(fy), href: "/profile?tab=year" },
            ]}
          />

          <SectionTitle icon="programmes">{p.attended}</SectionTitle>
          {!started ? (
            <Empty>{p.termNotStarted}</Empty>
          ) : rows.length === 0 ? (
            <Empty>{p.none}</Empty>
          ) : (
            <div className="profile-card">
              <div className="profile-big">{fmt(p.attendedCount, { n: rows.length })}</div>
              <div className="profile-sub">{p.byType}</div>
              <div className="profile-kinds">
                {[...kinds.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .map(([k, n]) => (
                    <span key={k}>
                      {kindName(k)} · {n}
                    </span>
                  ))}
              </div>
              <div className="profile-sub" style={{ marginTop: 10 }}>
                {fmt(p.places, { n: places })}
              </div>
              <Link href="/map" className="profile-map">
                {p.onMap}
              </Link>
            </div>
          )}

          <SectionTitle icon="fund">{t.fund.title}</SectionTitle>
          {hasFund && tab === "year" && !totals.allYearly ? <p className="note">{t.fund.notAllYearly}</p> : null}
          {!hasFund ? (
            <p className="note">{t.fund.noFund}</p>
          ) : (
            <div className="profile-card">
              <div className="profile-sub">{tab === "year" ? fmt(t.fund.leftIn, { fy: fyLabel(fy) }) : t.fund.leftTerm}</div>
              <div className="profile-big">
                {f.balance === null ? t.fund.noLimit : f.balance < 0 ? `${t.fund.over} · ${fmt(t.fund.overBy, { amount: rupees(-f.balance) })}` : rupees(f.balance)}
              </div>
              {denom > 0 ? (
                <div className="profile-bar" aria-hidden="true">
                  <span className="bar-spent" style={{ width: `${spentPct}%` }} />
                  <span className="bar-needed" style={{ width: `${neededPct}%` }} />
                </div>
              ) : null}
              <dl className="profile-figures">
                <div>
                  <dt>{t.fund.spent}</dt>
                  <dd>{rupees(f.spent)}</dd>
                </div>
                <div>
                  <dt>{t.fund.needed}</dt>
                  <dd>{rupees(f.needed)}</dd>
                </div>
                <div>
                  <dt>{tab === "year" ? t.fund.yearLimit : t.fund.termLimit}</dt>
                  <dd>{f.limit === null ? t.fund.noLimit : rupees(f.limit)}</dd>
                </div>
              </dl>
              <div className="profile-sub" style={{ marginTop: 10 }}>
                {p.works}: {fmt(p.worksDone, { n: f.finished })} · {fmt(p.worksRunning, { n: f.running })}
              </div>
            </div>
          )}

          {latest.length > 0 ? (
            <>
              <SectionTitle icon="history" action={<Link href="/programmes?f=done">{p.all}</Link>}>{p.latest}</SectionTitle>
              <ListBox>
                {latest.map((r) => {
                  const day = <small>{dmy(istDateKey(r.startsAt)).slice(0, 5)}</small>;
                  return hides(eyes, r) ? (
                    <div key={r.id} className="profile-latest-row">
                      {day}
                      <span>{t.prog.privateBusy}</span>
                    </div>
                  ) : (
                    <Link key={r.id} href={`/programmes/${r.id}`} className="profile-latest-row">
                      {day}
                      <span>{r.title}</span>
                    </Link>
                  );
                })}
              </ListBox>
            </>
          ) : null}
        </div>
      </PageBody>
    </>
  );
});
