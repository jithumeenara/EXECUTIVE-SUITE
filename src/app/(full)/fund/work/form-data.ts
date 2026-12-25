import "server-only";
import { prisma } from "@/lib/db";
import { fyLabel } from "@/lib/fund-sums";
import { showsDelhi } from "@/lib/term";
import { inElection } from "@/lib/work-rules";
import { electionPeriods } from "@/server/funds";
import type { MemberView } from "@/server/member";
import { workYears } from "@/server/works";

/** The choices of the work form: categories of the funds in use, stages, officers, people, years. */
export async function workFormData(member: MemberView, today: string, keepCategory?: string) {
  const [cats, stages, officers, people, election] = await Promise.all([
    prisma.fundCategory.findMany({
      where: { OR: [{ fund: { active: true } }, ...(keepCategory ? [{ id: keepCategory }] : [])] },
      orderBy: [{ fund: { position: "asc" } }, { position: "asc" }, { name: "asc" }],
      select: { id: true, name: true, fundId: true, fund: { select: { name: true } } },
    }),
    prisma.workStage.findMany({ where: { active: true }, orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    prisma.officer.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, designation: true } }),
    prisma.person.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    electionPeriods(),
  ]);
  const funds = new Set(cats.map((c) => c.fundId));
  const y = workYears(member, today);
  return {
    categories: cats.map((c) => ({ id: c.id, fundId: c.fundId, name: funds.size > 1 ? `${c.name} · ${c.fund.name}` : c.name })),
    stages,
    officers: officers.map((o) => ({ id: o.id, name: o.designation ? `${o.name} (${o.designation})` : o.name })),
    people,
    years: y.years.map((fy) => ({ fy, label: fyLabel(fy) })),
    fy: y.chosen,
    election: inElection(today, election),
    esakshi: showsDelhi(member.post),
  };
}
