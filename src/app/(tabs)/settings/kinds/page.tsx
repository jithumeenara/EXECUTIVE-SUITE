import Link from "next/link";
import { signedIn } from "@/components/page-boundary";
import { kindIcon } from "@/components/ui/icon-map";
import { Icon } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Note, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { kindName, PRIVATE } from "@/lib/kinds";
import { kindRows } from "@/server/kinds";
import "@/app/fund-settings.css";

/** The office's own types of programme. Every office login. */
export default signedIn(async function KindsPage() {
  const t = await getDictionary();
  const w = t.kindSet;
  const rows = (await kindRows()).filter((r) => r.active && r.code !== PRIVATE);
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href="/settings" label={t.common.back} />} />
      <PageBody>
        <Note>{w.lead}</Note>
        <ListBox spaced>
          {rows.map((r) => (
            <ListRow key={r.code} href={`/settings/kinds/${r.code}`} icon={kindIcon(r.code)} tone="blue" title={kindName(t, r.code)} />
          ))}
        </ListBox>
        <Link href="/settings/kinds/new" className="fs-add">
          <Icon name="add" /> {w.add}
        </Link>
        <Note>{w.privateNote}</Note>
      </PageBody>
    </>
  );
});
