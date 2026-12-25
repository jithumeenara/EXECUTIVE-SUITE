import { io } from "next/cache";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { Balance, FundBar, FundFigures, WorkCard } from "@/components/fund-parts";
import { signedIn } from "@/components/page-boundary";
import { AddButton } from "@/components/ui/add-button";
import { BackLink, Empty, Note, PageBody, PageHeader } from "@/components/ui/page";
import { dmy, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { fyLabel } from "@/lib/fund-sums";
import { todayKey } from "@/lib/time";
import { byNeed } from "@/lib/work-rules";
import { fundOverview } from "@/server/funds";
import { getMember } from "@/server/member";
import "@/app/fund.css";

// A category (fund-04): its balance, bar and period, then its works as tinted cards, stuck first.
export default signedIn(async function CategoryPage({ params }: PageProps<"/fund/category/[id]">) {
  await io();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getDictionary();
  const w = t.fund;
  const [member, cat] = await Promise.all([getMember(), prisma.fundCategory.findUnique({ where: { id }, select: { fundId: true } })]);
  if (!member || !cat) notFound();
  const today = todayKey();
  const v = await fundOverview(cat.fundId, { from: member.from, to: member.to }, today);
  const c = v?.categories.find((x) => x.id === id);
  if (!v || !c) notFound();
  const works = byNeed(v.works.filter((x) => x.categoryId === id && c.figures.works.some((y) => y.id === x.id)));
  const period = c.period.kind === "year" ? `${w.periods.year} · ${fyLabel(v.fy)}` : c.period.kind === "term" ? w.periods.term : fmt(w.periods.dates, { from: dmy(c.period.from), to: dmy(c.period.to) });
  const back = ((await prisma.fund.count({ where: { active: true } })) > 1 ? `/fund?fund=${v.id}` : "/fund") as Route;
  return (
    <>
      <PageHeader title={c.name} leading={<BackLink href={back} label={t.common.back} />} />
      <PageBody>
        <Balance label={w.left} figures={c.figures} t={t} />
        <FundBar figures={c.figures} />
        <FundFigures figures={c.figures} limitLabel={w.catAmount} t={t} />
        <p className="fund-lines">{period}</p>
        {c.amount === null ? <Note>{w.noAmount}</Note> : null}
        {c.figures.earlierUnsplit ? <Note>{w.earlierUnsplit}</Note> : null}
        {works.length === 0 ? (
          <Empty>{w.noWorks}</Empty>
        ) : (
          works.map((x) => <WorkCard key={x.id} id={x.id} name={x.name} amount={x.sanctioned} stage={x.stage} hold={x.hold} t={t} />)
        )}
        {today > member.to ? null : <AddButton href={`/fund/work/new?category=${id}` as Route} label={w.addWork} />}
      </PageBody>
    </>
  );
});
