import Link from "next/link";
import type { Route } from "next";
import { BackLink, Empty, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import type { CurrentUser } from "@/lib/authz";
import { historyLines } from "@/lib/history-lines";
import { formatDateTime } from "@/lib/time";
import { nameFor } from "@/server/hidden-admin";
import { itemHistory } from "@/server/item-history";

/** The whole change history of one programme or work: who, when, and the old and new values. */
export async function ItemHistory({ type, id, title, back, before, user }: { type: "programme" | "work"; id: string; title: string; back: string; before: string | string[] | undefined; user: CurrentUser }) {
  const from = typeof before === "string" && !Number.isNaN(Date.parse(before)) ? new Date(before) : null;
  const [t, shown, { rows, more }] = await Promise.all([getDictionary(), nameFor(user), itemHistory(type, id, from)]);
  const w = t.itemHistory;
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href={back} label={t.common.back} />} />
      <PageBody>
        <p className="note">{title}</p>
        {rows.length === 0 ? (
          <Empty>{w.empty}</Empty>
        ) : (
          <ol className="list-box history-list">
            {rows.map((r) => {
              const h = historyLines(r, t);
              return (
                <li key={r.id} className="history-row">
                  <b>{h.title}</b>
                  {r.about ? <p>{r.about}</p> : null}
                  {h.lines.map((l, i) => (
                    <p key={i}>{l}</p>
                  ))}
                  <small>
                    {[r.actorKind === "app" ? w.app : shown(r.actorId, r.actorName), r.channel === "telegram" ? w.telegram : null, formatDateTime(r.createdAt)].filter(Boolean).join(" · ")}
                  </small>
                </li>
              );
            })}
          </ol>
        )}
        {more ? (
          <Link className="btn-big btn-sec mt-[14px]" href={`${back}/history?before=${encodeURIComponent(rows[rows.length - 1].createdAt.toISOString())}` as Route}>
            {w.older}
          </Link>
        ) : null}
      </PageBody>
    </>
  );
}
