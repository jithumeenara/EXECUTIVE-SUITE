import { signedIn } from "@/components/page-boundary";
import { IconTile } from "@/components/ui/icons";
import { ListBox } from "@/components/ui/list-box";
import { BackLink, Empty, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { dmy } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { ElectionForm, RemoveElection } from "./forms";
import "@/app/fund-settings.css";

// The election code of conduct (app-16). The office decides what is allowed; the app only stops counting days.
export default signedIn(async function ElectionPage() {
  const t = await getDictionary();
  const f = t.fundSet;
  const periods = await prisma.electionPeriod.findMany({ orderBy: { fromDay: "asc" }, select: { id: true, fromDay: true, toDay: true } });
  const key = (d: Date) => d.toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title={f.electionTitle} leading={<BackLink href="/settings?tab=office" label={t.common.back} />} />
      <PageBody>
        <Note>{f.electionNote}</Note>
        <SectionTitle>{f.electionList}</SectionTitle>
        {periods.length === 0 ? (
          <Empty>{f.electionNoneYet}</Empty>
        ) : (
          <ListBox spaced>
            {periods.map((p) => {
              const label = `${dmy(key(p.fromDay))} – ${dmy(key(p.toDay))}`;
              return (
                <div key={p.id} className="fs-row-plain">
                  <IconTile name="ballot" tone="blue" />
                  <span>{label}</span>
                  <RemoveElection id={p.id} label={label} />
                </div>
              );
            })}
          </ListBox>
        )}
        <SectionTitle>{f.electionAdd}</SectionTitle>
        <ElectionForm key={periods.length} />
      </PageBody>
    </>
  );
});
