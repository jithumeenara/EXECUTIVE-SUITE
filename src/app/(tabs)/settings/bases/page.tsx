import Link from "next/link";
import { signedIn } from "@/components/page-boundary";
import { Icon } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Empty, Note, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { prisma } from "@/lib/db";
import { getBases } from "@/server/stays";
import "@/app/fund-settings.css";

// Settings → homes and offices, one or more of each: from where a day starts (DECISIONS 28, 47).
export default signedIn(async function BasesPage() {
  const [t, bases] = await Promise.all([getDictionary(), getBases()]);
  const contacts = new Map((await prisma.memberBase.findMany({ where: { inCharge: { is: { active: true } } }, select: { id: true, inCharge: { select: { name: true } } } })).map((b) => [b.id, b.inCharge!.name]));
  const w = t.stay;
  return (
    <>
      <PageHeader title={w.basesTitle} leading={<BackLink href="/settings?tab=office" label={t.common.back} />} />
      <PageBody>
        {bases ? (
          <>
            <Note>{w.basesNote}</Note>
            {bases.list.length ? (
              <ListBox spaced className="mt-[14px]">
                {bases.list.map((b) => (
                  <ListRow
                    key={b.id}
                    href={`/settings/bases/${b.id}`}
                    icon={b.kind}
                    tone={b.kind === "home" ? "blue" : "violet"}
                    title={
                      <>
                        {b.label || w.kinds[b.kind]}
                        {b.id === bases.usual.base?.id ? <span className="tag">{w.usualTag}</span> : null}
                      </>
                    }
                    note={[b.place.name, b.place.latitude === null ? w.noPosition : null, contacts.has(b.id) ? fmt(w.contact, { name: contacts.get(b.id)! }) : null].filter(Boolean).join(" · ")}
                  />
                ))}
              </ListBox>
            ) : (
              <Empty>{w.basesNone}</Empty>
            )}
            <Link href="/settings/bases/new?kind=home" className="fs-add">
              <Icon name="add" /> {w.addHome}
            </Link>
            <Link href="/settings/bases/new?kind=office" className="fs-add">
              <Icon name="add" /> {w.addOffice}
            </Link>
          </>
        ) : (
          <>
            <Note>{t.refusals.memberFirst}</Note>
            <ListBox spaced className="mt-[14px]">
              <ListRow href="/settings/member" icon="profile" tone="blue" title={t.settings.memberRow} />
            </ListBox>
          </>
        )}
      </PageBody>
    </>
  );
});
