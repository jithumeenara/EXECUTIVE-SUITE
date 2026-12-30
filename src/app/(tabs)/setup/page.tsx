import { io } from "next/cache";
import type { Route } from "next";
import Link from "next/link";
import "@/app/setup.css";
import { signedIn } from "@/components/page-boundary";
import { Arrow } from "@/components/ui/icons";
import { PageBody, PageHeader } from "@/components/ui/page";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { getMember } from "@/server/member";

// First setup (DECISIONS.md, point 5): seven steps, any order, each can wait. Steps 2-7 open once
// the member is filled in. The pages they link to belong to Settings and the fund.
export default signedIn(async function SetupPage() {
  await io();
  const t = await getDictionary();
  const s = t.setup;
  const [member, fund, categories, stages, officers, works, earlier] = await Promise.all([
    getMember(),
    prisma.fund.findFirst({ where: { active: true }, orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, _count: { select: { years: true } } } }),
    prisma.fundCategory.count({ where: { fund: { removedAt: null } } }),
    prisma.workStage.count({ where: { removedAt: null } }),
    prisma.officer.count({ where: { removedAt: null } }),
    prisma.work.count({ where: { removedAt: null } }),
    prisma.fundEarlier.count({ where: { mode: { not: "none" } } }),
  ]);
  const fundBase = fund ? `/settings/funds/${fund.id}` : "/settings/funds/new";
  const steps: { href: string; done: boolean }[] = [
    { href: "/settings/member?first=1", done: member !== null },
    { href: fundBase, done: !!fund && fund._count.years > 0 },
    { href: fund ? `${fundBase}/categories` : "/settings/funds/new", done: categories > 0 },
    { href: "/settings/stages", done: stages > 0 },
    { href: "/settings/officers", done: officers > 0 },
    { href: "/fund/work/new", done: works > 0 },
    { href: fund ? `${fundBase}/earlier` : "/settings/funds/new", done: earlier > 0 },
  ];
  const now = steps.findIndex((x) => !x.done);
  return (
    <>
      <PageHeader title={s.title} />
      <PageBody>
        <p className="note" style={{ marginTop: 0, marginBottom: 14, fontSize: 15 }}>
          {s.lead}
        </p>
        <div className="list-box steps">
          {s.steps.map((name, i) => {
            const st = steps[i];
            const open = i === 0 || member !== null;
            const mark = <span className="step-n">{st.done ? "✓" : i + 1}</span>;
            if (!open) {
              return (
                <div key={name} className="step-row" aria-disabled="true">
                  {mark}
                  <span>
                    {name}
                    <small>{s.later}</small>
                  </span>
                </div>
              );
            }
            return (
              <Link key={name} href={st.href as Route} className={`step-row press${i === now ? " is-now" : ""}${st.done ? " is-done" : ""}`}>
                {mark}
                <span>
                  {name}
                  <small>{st.done ? s.done : fmt(s.step, { n: i + 1 })}</small>
                </span>
                <Arrow />
              </Link>
            );
          })}
        </div>
      </PageBody>
    </>
  );
});
