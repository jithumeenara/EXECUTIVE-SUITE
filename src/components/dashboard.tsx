import Link from "next/link";
import type { ReactNode } from "react";
import { DashHero } from "@/components/dash-hero";
import { FundBar, WorkCard } from "@/components/fund-parts";
import { Arrow, Icon, type IconName } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { Empty, SectionTitle } from "@/components/ui/page";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { dmy, fmt } from "@/i18n/format";
import { weekday } from "@/lib/calendar";
import { rupees } from "@/lib/fund-sums";
import { AlertAnswers } from "@/components/alert-answers";
import { MascotStage } from "@/components/mascot/stage";
import type { MascotView } from "@/lib/mascot";
import type { AlertCard } from "@/server/alert-cards";
import type { DashboardFigures } from "@/server/dashboard";
import type { ProgrammeCard } from "@/server/programmes";
import "@/app/fund.css";
import "@/app/dash.css";

/** So many works that need attention are shown; the fund page has them all. */
const STUCK_SHOWN = 3;

/** The dashboard: what is on, the week, the fund and the counts of the term (owner, 25 Dec 2026). */
export function Dashboard({ mascot, t, name, now, list, next, leg, safety, withNow, urgent, waiting, figures, dayHref, answersHref }: { /** What it does and says; null: this login does not have it, and the dashboard is as it was before. */ mascot: MascotView | null; /** What their own login still lacks. */ safety: ReactNode; withNow: ReactNode; t: Dictionary; name: string; now: Date; list: ProgrammeCard[]; next: ReactNode; leg: ReactNode; urgent: AlertCard[]; waiting: number; figures: DashboardFigures; dayHref: string; answersHref: string }) {
  const w = t.dash;
  const f = figures.funds.term;
  // As in the seven days below: a cancelled or postponed one is not a programme of today.
  const onToday = list.filter((p) => p.status !== "no" && p.status !== "put").length;
  const attendedToday = list.filter((p) => p.status === "done").length;
  const base = f.limit ?? 0;
  const percent = base > 0 ? Math.round((f.spent / base) * 100) : null;
  const most = Math.max(1, ...figures.week.map((d) => d.n));
  // The pieces are the same with and without the mascot; only their order and place differ.
  const today = (
    <Link href={dayHref} className="dash-today press">
      <Icon name="programmes" />
      <span>{onToday === 0 ? w.todayNone : onToday === 1 ? w.todayOne : fmt(w.todayLine, { n: onToday, done: attendedToday })}</span>
      <Arrow />
    </Link>
  );
  const waits = waiting ? (
    <ListBox small className="dash-waits">
      <ListRow href={answersHref} icon="bell" tone="red" title={waiting === 1 ? w.waitsOne : fmt(w.waits, { n: waiting })} />
    </ListBox>
  ) : null;
  const week = (
    <div className="dash-week">
      {figures.week.map((d, i) => (
        <Link key={d.day} href={`/calendar/${d.day}`} className="press" aria-current={i === 0 ? "date" : undefined} aria-label={fmt(w.weekDay, { day: t.days[weekday(d.day)], date: dmy(d.day), n: d.n === 0 ? t.common.none : d.n === 1 ? t.calendar.countOne : fmt(t.calendar.count, { n: d.n }) })}>
          <small>{t.daysShort[weekday(d.day)]}</small>
          <span className="dash-col" aria-hidden="true">
            <i style={{ height: `${Math.round((d.n / most) * 100)}%` }} />
          </span>
          <b>{d.n}</b>
          <small>{Number(d.day.slice(8))}</small>
        </Link>
      ))}
    </div>
  );
  const fund = figures.funds.funds === 0 ? (
    <Empty icon="wallet">{w.noFund}</Empty>
  ) : (
    <Link href="/fund?tab=term" className="dash-fund press">
      <span className="dash-fund-top">
        <span>
          <small>{w.fundTotal}</small>
          <b>{f.limit === null ? w.fundNoLimit : rupees(f.limit)}</b>
        </span>
        {percent === null ? null : <em>{fmt(w.fundPercent, { n: percent })}</em>}
      </span>
      <FundBar figures={f} />
      <span className="dash-fund-two">
        <span className="st-done">
          <small>{w.fundSpent}</small>
          <b>{rupees(f.spent)}</b>
        </span>
        {f.balance === null ? null : (
          <span className={f.balance < 0 ? "st-no" : undefined}>
            <small>{f.balance < 0 ? w.fundOver : w.fundLeft}</small>
            <b>{rupees(f.balance)}</b>
          </span>
        )}
      </span>
    </Link>
  );
  const tiles = (
    <div className="dash-tiles">
      <Tile href="/programmes?f=done" icon="check" status="done" n={figures.attended} label={w.attended} />
      <Tile href="/todo" icon="todo" status="ask" n={figures.promises} label={w.promises} />
      <Tile href="/fund?tab=term" icon="stages" status="next" n={f.running} label={w.running} />
      <Tile href="/fund?tab=term" icon="official" status="put" n={f.finished} label={w.finished} />
    </div>
  );
  const stuck = figures.funds.stuck.length ? (
    <div className="dash-stuck">
      <SectionTitle icon="hourglass">{w.attention}</SectionTitle>
      {figures.funds.stuck.slice(0, STUCK_SHOWN).map((x) => (
        <WorkCard key={x.id} id={x.id} name={x.name} amount={x.sanctioned} stage={x.stage} hold={x.hold} t={t} />
      ))}
    </div>
  ) : null;

  if (mascot)
    return (
      <div className="dash" data-mascot="">
        <DashHero name={name} at={now.getTime()} stage={<MascotStage view={mascot} names={{ name: t.mascot.name, voice: t.mascot.voice }} />}>
          {today}
        </DashHero>
        <div className="dash-now">
          {urgent.length ? <AlertAnswers items={urgent} /> : null}
          {leg}
          {/* When nothing is left, the mascot says it. */}
          {next}
          {waits}
          {withNow}
          {safety}
        </div>
        <div>
          <SectionTitle className="dash-first" icon="calendar">{w.week}</SectionTitle>
          {week}
          <SectionTitle icon="clock">{w.onTime}</SectionTitle>
          <OnTimeCard t={t} o={figures.onTime} />
        </div>
        <div className="dash-money">
          <SectionTitle className="dash-first" icon="fund">{w.fund}</SectionTitle>
          {fund}
        </div>
        <div>
          <SectionTitle className="dash-first" icon="chart">{w.counts}</SectionTitle>
          {tiles}
        </div>
        {stuck}
      </div>
    );

  return (
    <div className="dash">
      <DashHero name={name} at={now.getTime()}>
        {today}
      </DashHero>

      <div className="dash-now">
        {urgent.length ? <AlertAnswers items={urgent} /> : null}
        {leg}
        {next ?? (list.length ? <Empty icon="check">{w.noNext}</Empty> : null)}
        {waits}
        {safety}
        <SectionTitle icon="calendar">{w.week}</SectionTitle>
        {week}
      </div>

      <div className="dash-money">
        <SectionTitle className="dash-first" icon="fund">{w.fund}</SectionTitle>
        {fund}
        <SectionTitle icon="clock">{w.onTime}</SectionTitle>
        <OnTimeCard t={t} o={figures.onTime} />
        <SectionTitle icon="chart">{w.counts}</SectionTitle>
        {tiles}
      </div>

      {stuck}
      {withNow}
    </div>
  );
}

/** At how many places on time, of those where the arrival was marked; a tap opens the list. */
function OnTimeCard({ t, o }: { t: Dictionary; o: DashboardFigures["onTime"] }) {
  const w = t.dash;
  const all = o.onTime + o.late;
  return (
    <Link href="/reports?r=ontime&p=term" className="dash-ontime press">
      {all === 0 ? (
        <span>{w.onTimeNone}</span>
      ) : (
        <span>
          <b>{fmt(w.onTimeShare, { n: o.onTime, all })}</b>
          <span className="dash-ontime-bar" aria-hidden="true">
            <i style={{ width: `${Math.round((o.onTime / all) * 100)}%` }} />
          </span>
          <small>
            {fmt(w.onTimeLate, { n: o.late })}
            {o.unmarked ? ` · ${fmt(w.onTimeUnmarked, { n: o.unmarked })}` : ""}
          </small>
        </span>
      )}
      <Arrow />
    </Link>
  );
}

function Tile({ href, icon, status, n, label }: { href: "/programmes?f=done" | "/todo" | "/fund?tab=term"; icon: IconName; status: "done" | "ask" | "next" | "put"; n: number; label: string }) {
  return (
    <Link href={href} className={`dash-tile press st-${status}`}>
      <i aria-hidden="true">
        <Icon name={icon} />
      </i>
      <b>{n.toLocaleString("en-IN")}</b>
      <span>{label}</span>
    </Link>
  );
}
