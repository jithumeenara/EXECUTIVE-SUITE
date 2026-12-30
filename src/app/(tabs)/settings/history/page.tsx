import Link from "next/link";
import { signedIn } from "@/components/page-boundary";
import { FilterChips } from "@/components/ui/chips";
import { BackLink, Empty, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import type { CurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { coveredHistory } from "@/server/private";
import { formatDateTime } from "@/lib/time";

const PAGE = 50;

// All changes (Global Admin only): who changed what, newest first; filter by person.
// Entries can never be changed or removed (append-only table).
export default signedIn(async function HistoryPage({ searchParams, user }: PageProps<"/settings/history"> & { user: CurrentUser }) {
  const t = await getDictionary();
  const w = t.history;
  const q = await searchParams;
  const who = typeof q.who === "string" && q.who.length <= 64 ? q.who : "";
  const before = typeof q.before === "string" && !Number.isNaN(Date.parse(q.before)) ? new Date(q.before) : null;
  const people = await prisma.user.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, username: true } });
  const rows = await prisma.auditLog.findMany({
    where: { ...(who === "app" ? { actorKind: "app" } : who ? { actorId: who } : {}), ...(before ? { createdAt: { lt: before } } : {}) },
    orderBy: { createdAt: "desc" },
    take: PAGE + 1,
    select: { id: true, createdAt: true, actorKind: true, actorId: true, actorName: true, channel: true, action: true, entityId: true, summary: true },
  });
  // What was done to a private programme they do not see, but not what it is.
  const covered = await coveredHistory(user);
  // A name can be changed by its owner; the user name cannot.
  const userNames = new Map(people.map((p) => [p.id, p.username]));
  const more = rows.length > PAGE;
  const shown = rows.slice(0, PAGE);
  const href = (id: string) => (id ? `/settings/history?who=${encodeURIComponent(id)}` : "/settings/history");
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href="/settings?tab=admin" label={t.common.back} />}>
        <FilterChips
          label={w.title}
          current={who}
          chips={[{ key: "", label: w.all, href: href("") }, ...people.map((p) => ({ key: p.id, label: p.name, href: href(p.id) })), { key: "app", label: w.app, href: href("app") }]}
        />
      </PageHeader>
      <PageBody>
        {shown.length === 0 ? (
          <Empty>{w.empty}</Empty>
        ) : (
          <div className="list-box">
            {shown.map((r) => (
              <div key={r.id} className="history-row">
                <b>{r.actorKind === "app" ? w.app : r.actorName}</b>
                {r.actorId && userNames.get(r.actorId) ? <small className="history-user"> · {userNames.get(r.actorId)}</small> : null}
                {r.channel === "telegram" ? <span className="tag">{w.telegram}</span> : null}
                <p>{r.entityId && covered.has(r.entityId) ? `${t.prog.privateBusy} (${r.action})` : r.summary}</p>
                <small>{formatDateTime(r.createdAt)}</small>
              </div>
            ))}
          </div>
        )}
        {more ? (
          <Link className="btn-big btn-sec mt-[14px]" href={`${href(who)}${who ? "&" : "?"}before=${encodeURIComponent(shown[shown.length - 1].createdAt.toISOString())}`}>
            {w.older}
          </Link>
        ) : null}
      </PageBody>
    </>
  );
}, "history");
