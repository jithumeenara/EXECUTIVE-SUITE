import { notFound } from "next/navigation";
import { z } from "zod";
import { fmt } from "@/i18n/format";
import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { isStageMark } from "@/lib/work-rules";
import { stageUses } from "@/server/work-setup";
import { RemoveStage, StageForm, StageSwitch } from "../forms";
import "@/app/fund-settings.css";

export default signedIn(async function StagePage({ params }: PageProps<"/settings/stages/[id]">) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const s = await prisma.workStage.findUnique({ where: { id } });
  if (!s) notFound();
  const uses = await stageUses(id);
  const t = await getDictionary();
  const f = t.fundSet;
  return (
    <>
      <PageHeader title={s.name} leading={<BackLink href="/settings/stages" label={t.common.back} />} />
      <PageBody>
        {s.active ? null : <p className="tag tag-off" style={{ marginLeft: 0 }}>{f.off}</p>}
        <StageForm stage={{ id: s.id, version: s.version, name: s.name, alertDays: s.alertDays, mark: isStageMark(s.mark) ? s.mark : "", usual: s.usual }} />
        <div className="mt-[12px] form-card">
          <StageSwitch id={s.id} active={s.active} />
        </div>
        {s.mark ? null : (
          <div className="mt-[12px] form-card">
            {uses.works > 0 || uses.categories > 0 ? <Note>{fmt(f.stageUsed, { n: uses.works, m: uses.categories })}</Note> : <RemoveStage id={s.id} version={s.version} />}
          </div>
        )}
      </PageBody>
    </>
  );
});
