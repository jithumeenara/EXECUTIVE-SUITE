import "server-only";
import { prisma } from "@/lib/db";
import { fyLabel } from "@/lib/fund-sums";
import { categoryStages } from "@/lib/stage-list";
import { showsDelhi } from "@/lib/term";
import { inElection } from "@/lib/work-rules";
import { electionPeriods } from "@/server/funds";
import type { MemberView } from "@/server/member";
import { workYears } from "@/server/works";

/** The choices of the work form: categories of the funds in use, stages, officers, people, years. */
export async function workFormData(member: MemberView, today: string, keepCategory?: string) {
  const [cats, stages, officers, people, election, ownRows] = await Promise.all([
    prisma.fundCategory.findMany({
      where: { OR: [{ fund: { active: true } }, ...(keepCategory ? [{ id: keepCategory }] : [])] },
      orderBy: [{ fund: { position: "asc" } }, { position: "asc" }, { name: "asc" }],
      select: { id: true, name: true, fundId: true, fund: { select: { name: true } } },
    }),
    prisma.workStage.findMany({ where: { active: true }, orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true, position: true, mark: true, usual: true } }),
    prisma.officer.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, designation: true } }),
    prisma.person.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    electionPeriods(),
    prisma.fundCategoryStage.findMany({ orderBy: { position: "asc" }, select: { categoryId: true, stageId: true } }),
  ]);
  // The stage choices of each category: its own list in order, or the usual stages.
  const own = new Map<string, string[]>();
  for (const r of ownRows) own.set(r.categoryId, [...(own.get(r.categoryId) ?? []), r.stageId]);
  const stageLists: Record<string, string[]> = {};
  for (const c of cats) stageLists[c.id] = categoryStages(stages, own.get(c.id) ?? []).map((x) => x.id);
  const funds = new Set(cats.map((c) => c.fundId));
  const y = workYears(member, today);
  return {
    categories: cats.map((c) => ({ id: c.id, fundId: c.fundId, name: funds.size > 1 ? `${c.name} · ${c.fund.name}` : c.name })),
    stages: stages.map((x) => ({ id: x.id, name: x.name })),
    /** Category id to the ids of its stages, in order. */
    stageLists,
    officers: officers.map((o) => ({ id: o.id, name: o.designation ? `${o.name} (${o.designation})` : o.name })),
    people,
    years: y.years.map((fy) => ({ fy, label: fyLabel(fy) })),
    fy: y.chosen,
    election: inElection(today, election),
    esakshi: showsDelhi(member.post),
  };
}
