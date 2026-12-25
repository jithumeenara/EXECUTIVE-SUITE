import { notFound } from "next/navigation";
import { z } from "zod";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { categoryStages } from "@/lib/stage-list";
import { StagesForm } from "./stages-form";
import "@/app/fund-settings.css";

export default signedIn(async function CategoryStagesPage({ params }: PageProps<"/settings/funds/[id]/categories/[cid]/stages">) {
  const { id, cid } = await params;
  if (!z.string().uuid().safeParse(id).success || !z.string().uuid().safeParse(cid).success) notFound();
  const c = await prisma.fundCategory.findUnique({ where: { id: cid }, select: { id: true, fundId: true, name: true, version: true, stages: { orderBy: { position: "asc" }, select: { stageId: true } } } });
  if (!c || c.fundId !== id) notFound();
  const active = await prisma.workStage.findMany({ where: { active: true }, orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true, position: true, mark: true, usual: true } });
  const own = c.stages.map((s) => s.stageId);
  const now = categoryStages(active, own);
  const ticked = new Set(now.map((s) => s.id));
  // The current list first, in its order; the stages it does not use after it.
  const items = [...now, ...active.filter((s) => !ticked.has(s.id))].map((s) => ({ id: s.id, name: s.name, marked: !!s.mark, on: ticked.has(s.id) }));
  const t = await getDictionary();
  return (
    <>
      <PageHeader title={t.fundSet.catStages} small={c.name} leading={<BackLink href={`/settings/funds/${id}/categories/${cid}`} label={t.common.back} />} />
      <PageBody>
        <StagesForm fundId={id} categoryId={c.id} version={c.version} own={own.length > 0} items={items} />
      </PageBody>
    </>
  );
});
