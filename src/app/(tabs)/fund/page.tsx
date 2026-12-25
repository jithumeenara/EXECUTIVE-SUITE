import { io } from "next/cache";
import Link from "next/link";
import type { Route } from "next";
import { Balance, FundBar, FundFigures, WorkCard } from "@/components/fund-parts";
import { signedIn } from "@/components/page-boundary";
import { AddButton } from "@/components/ui/add-button";
import { FilterChips } from "@/components/ui/chips";
import { Icon } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { Empty, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { Tabs } from "@/components/ui/tabs";
import { dmy, fmt, spanText } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { rupees } from "@/lib/fund-sums";
import { termLeft } from "@/lib/term";
import { todayKey } from "@/lib/time";
import { activeFunds, fundOverview } from "@/server/funds";
import { getMember } from "@/server/member";
import "@/app/fund.css";

// ഫണ്ട് (REBUILD.md 6.5, fund-01 / fund-02 / app-15): tabs "this year" and "term"; one large
// balance, a thin bar, three figures; earlier spending; works needing attention; categories with
// their balance. With more than one fund their names stand above the tabs.
export default signedIn(async function FundPage({ searchParams }: PageProps<"/fund">) {
  await io();
  const t = await getDictionary();
  const w = t.fund;
  const sp = await searchParams;
  const asked = sp.tab === "term" ? "term" : "year";
  const member = await getMember();
  const settings = (
    <Link href="/settings" className="head-btn press" aria-label={w.settings}>
      <Icon name="settings" />
    </Link>
  );
  if (!member) {
    return (
      <>
        <PageHeader title={w.title} trailing={settings} />
        <PageBody>
          <Note>
            <Link href="/setup">{t.refusals.memberFirst}</Link>
          </Note>
        </PageBody>
      </>
    );
  }
  const funds = await activeFunds();
  const chosen = funds.find((f) => f.id === sp.fund) ?? funds[0];
  if (!chosen) {
    return (
      <>
        <PageHeader title={w.title} trailing={settings} />
        <PageBody>
          <Empty>{w.noFund}</Empty>
          <Link href={"/settings/funds/new" as Route} className="btn-big btn-sec">
            {w.addFund}
          </Link>
        </PageBody>
      </>
    );
  }
  const today = todayKey();
  const term = { from: member.from, to: member.to };
  const [v, stages, officers] = await Promise.all([fundOverview(chosen.id, term, today), prisma.workStage.count({ where: { active: true } }), prisma.officer.count({ where: { active: true } })]);
  if (!v) return null;
  const href = (k: { fund?: string; tab?: string }) => {
    const q = new URLSearchParams();
    if (funds.length > 1) q.set("fund", k.fund ?? chosen.id);
    if ((k.tab ?? asked) === "term") q.set("tab", "term");
    const s = q.toString();
    return s ? `/fund?${s}` : "/fund";
  };
  // One amount for the whole term: there is no "this year" to show beside it.
  const whole = v.span.years === 0;
  const tab = whole ? "term" : asked;
  const yearly = v.span.years === 1;
  const fig = tab === "term" ? v.term : v.year;
  const missing = [
    v.year.ownLimit === null && v.termLimit.amount === null ? w.missingWhat.limits : null,
    v.categories.length === 0 ? w.missingWhat.categories : null,
    stages === 0 ? w.missingWhat.stages : null,
    officers === 0 ? w.missingWhat.officers : null,
  ].filter((x): x is string => x !== null);
  const election = v.election.find((p) => p.from <= today && today <= p.to);
  const left = termLeft(member.to, today);
  const over = today > member.to;
  const catNote = (c: (typeof v.categories)[number]) => {
    const n = c.count === 1 ? w.oneWork : fmt(w.works, { n: c.count });
    return c.period.kind === "dates" ? `${n} · ${fmt(w.until, { date: dmy(c.period.to) })}` : n;
  };
  return (
    <>
      <PageHeader title={w.title} trailing={settings}>
        {funds.length > 1 ? (
          <div className="fund-switch">
            <FilterChips label={w.funds} current={chosen.id} chips={funds.map((f) => ({ key: f.id, label: f.name, href: href({ fund: f.id }) }))} />
          </div>
        ) : null}
        {whole ? null : (
          <Tabs
            label={w.title}
            current={tab}
            tabs={[
              { key: "year", label: yearly ? w.year : v.span.label, href: href({ tab: "year" }) },
              { key: "term", label: w.term, href: href({ tab: "term" }) },
            ]}
          />
        )}
      </PageHeader>
      <PageBody>
        {missing.length ? (
          <p className="fund-warn">
            {fmt(w.missing, { what: missing.join(", ") })} · <Link href="/setup">{w.fillIn}</Link>
          </p>
        ) : null}
        {election ? <p className="fund-warn">{fmt(w.election, { date: dmy(election.to) })}</p> : null}
        {over ? <p className="fund-warn">{w.termOver}</p> : null}

        {tab === "term" ? <p className="fund-lines">{fmt(w.termLine, { from: dmy(member.from), to: dmy(member.to), left: left ? `${spanText(left, t.units)} ${w.left}` : w.over })}</p> : null}
        <Balance label={tab === "term" ? w.leftTerm : fmt(w.leftIn, { fy: v.span.label })} figures={fig} t={t} />
        <FundBar figures={fig} />
        <FundFigures figures={fig} limitLabel={tab === "term" ? w.termLimit : yearly ? w.yearLimit : w.periodLimit} t={t} />
        <div className="fund-lines">
          {tab === "term" && v.termLimit.workedOut && v.termLimit.amount !== null ? <span>{w.workedOut}</span> : null}
          {tab === "year" && v.year.carriedIn > 0 ? <span>{fmt(w.carried, { amount: rupees(v.year.carriedIn) })}</span> : null}
          {tab === "year" && v.year.carriedIn < 0 ? <span>{fmt(w.carriedOver, { amount: rupees(v.year.carriedIn) })}</span> : null}
          {fig.earlier.used > 0 ? <span>{fmt(w.earlierIn, { amount: rupees(fig.earlier.used) })}</span> : null}
          {tab === "year" && v.year.stillToPayEarlier > 0 ? <span>{fmt(w.stillToPay, { amount: rupees(v.year.stillToPayEarlier) })}</span> : null}
          {tab === "year" && (v.area.sc.amount > 0 || v.area.st.amount > 0) ? (
            <span>
              {fmt(w.area, {
                sc: v.area.sc.percent === null ? rupees(v.area.sc.amount) : `${v.area.sc.percent}%`,
                st: v.area.st.percent === null ? rupees(v.area.st.amount) : `${v.area.st.percent}%`,
              })}
            </span>
          ) : null}
        </div>

        {v.stuck.length ? (
          <>
            <SectionTitle>{w.attention}</SectionTitle>
            {v.stuck.slice(0, 5).map((x) => (
              <WorkCard key={x.id} id={x.id} name={x.name} amount={x.sanctioned} stage={x.stage} hold={x.hold} t={t} />
            ))}
          </>
        ) : null}

        <SectionTitle>{w.categories}</SectionTitle>
        {v.categories.length === 0 ? (
          <Empty>{w.noCategory}</Empty>
        ) : (
          <ListBox>
            {v.categories.map((c) => {
              const f = c.figures;
              const money =
                f.balance === null ? (
                  <span className="fund-money">
                    {rupees(f.used)}
                    <small>{w.used}</small>
                  </span>
                ) : f.balance < 0 ? (
                  <span className="fund-money is-over">
                    {fmt(w.overBy, { amount: rupees(f.balance) })}
                    <small>{w.over}</small>
                  </span>
                ) : (
                  <span className="fund-money">
                    {rupees(f.balance)}
                    <small>{w.left}</small>
                  </span>
                );
              return (
                <ListRow
                  key={c.id}
                  href={`/fund/category/${c.id}`}
                  title={
                    <span className="fund-row">
                      <span>
                        {c.name}
                        <small>{catNote(c)}</small>
                      </span>
                      {money}
                    </span>
                  }
                />
              );
            })}
          </ListBox>
        )}
        {over ? null : <AddButton href={(funds.length > 1 ? `/fund/work/new?fund=${chosen.id}` : "/fund/work/new") as Route} label={w.addWork} />}
      </PageBody>
    </>
  );
});
