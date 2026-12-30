import { notFound } from "next/navigation";
import { z } from "zod";
import { signedIn } from "@/components/page-boundary";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Note, PageBody, PageHeader } from "@/components/ui/page";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { spanOf } from "@/lib/fund-sums";
import { plain } from "../../../money";
import { CategoryForm, RemoveCategory } from "../category-form";
import "@/app/fund-settings.css";

export default signedIn(async function CategoryPage({ params }: PageProps<"/settings/funds/[id]/categories/[cid]">) {
  const { id, cid } = await params;
  if (!z.string().uuid().safeParse(id).success || !z.string().uuid().safeParse(cid).success) notFound();
  const c = await prisma.fundCategory.findUnique({ where: { id: cid }, include: { fund: { select: { span: true } } } });
  if (!c || c.fundId !== id) notFound();
  // The list opens with the stages still in use; one that was switched off or deleted is not counted.
  const own = await prisma.fundCategoryStage.findMany({ where: { categoryId: cid }, select: { stage: { select: { active: true } } } });
  const works = await prisma.work.count({ where: { categoryId: cid } });
  const t = await getDictionary();
  const f = t.fundSet;
  const key = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");
  const period = c.period === "term" || c.period === "dates" ? c.period : "year";
  return (
    <>
      <PageHeader title={c.name} leading={<BackLink href={`/settings/funds/${id}/categories`} label={t.common.back} />} />
      <PageBody>
        <CategoryForm
          fundId={id}
          span={spanOf(c.fund.span, null).years}
          category={{ id: c.id, version: c.version, name: c.name, amount: plain(c.amount === null ? null : Number(c.amount)), period, from: key(c.periodFrom), to: key(c.periodTo) }}
        />
        <div className="mt-[12px]">
          <ListBox spaced>
            <ListRow href={`/settings/funds/${id}/categories/${cid}/stages`} icon="stages" tone="yellow" title={f.catStages} note={own.length === 0 ? f.catStagesUsual : fmt(f.catStagesCount, { n: own.filter((s) => s.stage.active).length })} />
          </ListBox>
        </div>
        <div className="mt-[12px] form-card">
          {works > 0 ? <Note>{fmt(f.inUse, { n: works })}</Note> : <RemoveCategory id={c.id} fundId={id} />}
        </div>
      </PageBody>
    </>
  );
});
