import Link from "next/link";
import { signedIn } from "@/components/page-boundary";
import { Icon } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Empty, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import "@/app/fund-settings.css";

// Officers who hold files. Every office login; never deleted, only switched off.
export default signedIn(async function OfficersPage() {
  const t = await getDictionary();
  const f = t.fundSet;
  const officers = await prisma.officer.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true, designation: true, office: true, active: true } });
  return (
    <>
      <PageHeader title={f.officers} leading={<BackLink href="/settings?tab=funds" label={t.common.back} />} />
      <PageBody>
        {officers.length === 0 ? (
          <Empty>{f.noOfficers}</Empty>
        ) : (
          <ListBox spaced>
            {officers.map((o) => (
              <ListRow
                key={o.id}
                href={`/settings/officers/${o.id}`} icon="officer" tone="yellow"
                title={
                  <>
                    {o.name}
                    {o.active ? null : <span className="tag tag-off">{f.off}</span>}
                  </>
                }
                note={[o.designation, o.office].filter(Boolean).join(" · ") || undefined}
              />
            ))}
          </ListBox>
        )}
        <Link href="/settings/officers/new" className="fs-add">
          <Icon name="add" /> {f.officerNew}
        </Link>
      </PageBody>
    </>
  );
});
