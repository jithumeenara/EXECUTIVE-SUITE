import { signedIn } from "@/components/page-boundary";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { BackLink, Empty, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { AddLoginForm } from "./forms";

// Logins (Global Admin only). Every login but the Global Admin has the same office role.
export default signedIn(async function LoginsPage({ user }) {
  const t = await getDictionary();
  const w = t.logins;
  const people = await prisma.user.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true, username: true, role: true, active: true } });
  const others = people.filter((p) => p.id !== user.id);
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href="/settings?tab=admin" label={t.common.back} />} />
      <PageBody>
        <ListBox spaced>
          {people
            .filter((p) => p.id === user.id)
            .map((p) => (
              <ListRow
                key={p.id}
                href={`/settings/password`} icon="key" tone="yellow"
                title={
                  <>
                    {p.name}
                    <span className="tag tag-ga">{w.ga}</span>
                  </>
                }
                note={`${p.username} · ${w.you}`}
              />
            ))}
          {others.map((p) => (
            <ListRow
              key={p.id}
              href={`/settings/logins/${p.id}`} icon="profile" tone="violet"
              title={
                <>
                  {p.name}
                  {p.active ? null : <span className="tag tag-off">{w.off}</span>}
                </>
              }
              note={`${p.username} · ${w.office}`}
            />
          ))}
        </ListBox>
        {others.length === 0 ? <Empty>{w.none}</Empty> : null}
        <SectionTitle>{w.add}</SectionTitle>
        <AddLoginForm />
      </PageBody>
    </>
  );
}, "accounts");
