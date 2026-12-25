import Link from "next/link";
import { QuickForm } from "@/components/form";
import { signedIn } from "@/components/page-boundary";
import { Icon } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Empty, PageBody, PageHeader } from "@/components/ui/page";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { isStageMark } from "@/lib/work-rules";
import { orderStage } from "./actions";
import { StartNine } from "./forms";
import "@/app/fund-settings.css";

// Stages of a work, in order. Every office login; never deleted, only switched off.
export default signedIn(async function StagesPage() {
  const t = await getDictionary();
  const f = t.fundSet;
  const stages = await prisma.workStage.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true, alertDays: true, mark: true, active: true, usual: true } });
  return (
    <>
      <PageHeader title={f.stages} leading={<BackLink href="/settings?tab=funds" label={t.common.back} />} />
      <PageBody>
        {stages.length === 0 ? (
          <>
            <Empty>{f.noStages}</Empty>
            <div className="form-card">
              <StartNine />
            </div>
          </>
        ) : (
          <ListBox spaced>
            {stages.map((s, i) => (
              <div key={s.id} className="fs-row">
                <ListRow
                  href={`/settings/stages/${s.id}`} icon={s.mark === "billPassed" ? "check" : "stages"} tone="yellow"
                  title={
                    <>
                      {s.name}
                      {s.active ? null : <span className="tag tag-off">{f.off}</span>}
                      {s.active && !s.usual ? <span className="tag tag-off">{f.stageOwnOnly}</span> : null}
                    </>
                  }
                  note={
                    <>
                      {fmt(f.daysShort, { n: s.alertDays })}
                      {isStageMark(s.mark) ? <span className="fs-mark">{f.marks[s.mark]}</span> : null}
                    </>
                  }
                />
                <div className="fs-move-box">
                  <QuickForm action={orderStage} values={{ id: s.id, dir: "up", with: stages[i - 1]?.id ?? "" }} className="fs-move" label={`${f.up}: ${s.name}`}>
                    <Icon name="up" />
                  </QuickForm>
                  <QuickForm action={orderStage} values={{ id: s.id, dir: "down", with: stages[i + 1]?.id ?? "" }} className="fs-move" label={`${f.down}: ${s.name}`}>
                    <Icon name="down" />
                  </QuickForm>
                </div>
              </div>
            ))}
          </ListBox>
        )}
        <Link href="/settings/stages/new" className="fs-add">
          <Icon name="add" /> {f.stageNew}
        </Link>
      </PageBody>
    </>
  );
});
