import { io } from "next/cache";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { amountForInput } from "@/lib/fund-input";
import { todayKey } from "@/lib/time";
import { getMember } from "@/server/member";
import { workFormData } from "../../form-data";
import { WorkForm } from "../../work-form";
import "@/app/fund.css";

// Change a work's details. Its stage changes only through ഫയൽ നീങ്ങി on the work page.
export default signedIn(async function EditWorkPage({ params }: PageProps<"/fund/work/[id]/edit">) {
  await io();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getDictionary();
  const [member, work] = await Promise.all([
    getMember(),
    prisma.work.findUnique({
      where: { id },
      select: { id: true, version: true, categoryId: true, name: true, sanctioned: true, place: true, fy: true, since: true, area: true, esakshi: true, followUpOn: true, responsibleId: true, note: true, removedAt: true },
    }),
  ]);
  if (!member || !work || work.removedAt) notFound();
  const d = await workFormData(member, todayKey(), work.categoryId);
  const day = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : "");
  return (
    <>
      <PageHeader title={t.work.editTitle} leading={<BackLink href={`/fund/work/${id}` as Route} label={t.common.back} close />} />
      <PageBody>
        <WorkForm
          work={{
            id: work.id,
            version: work.version,
            categoryId: work.categoryId,
            name: work.name,
            sanctioned: amountForInput(work.sanctioned),
            place: work.place ?? "",
            fy: work.fy,
            since: day(work.since),
            area: work.area ?? "",
            esakshi: work.esakshi ?? "",
            followUpOn: day(work.followUpOn),
            responsibleId: work.responsibleId ?? "",
            note: work.note ?? "",
          }}
          categories={d.categories}
          stages={d.stages}
          officers={d.officers}
          people={d.people}
          years={d.years}
          fy={work.fy}
          categoryId={work.categoryId}
          election={false}
          esakshi={d.esakshi}
        />
      </PageBody>
    </>
  );
});
