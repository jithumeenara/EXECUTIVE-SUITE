import type { Metadata } from "next";
import { Download } from "lucide-react";
import { Card, PageHeader, buttonClass } from "@/components/ui";
import { requireUser } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { AUDIT_TYPES, auditQuery, auditWhere, parseAuditFilter } from "@/lib/audit-filter";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Audit log" };

const SHOWN = 300;
const field = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm focus:border-brand-600 focus:outline-none";

export default async function AuditPage({ searchParams }: PageProps<"/settings/audit">) {
  await requireUser(USER_MANAGERS);
  const sp = await searchParams;
  const filter = parseAuditFilter((k) => sp[k]);
  const where = auditWhere(filter);
  const [entries, total, people] = await Promise.all([
    prisma.auditLog.findMany({ where, include: { actor: { select: { name: true } } }, orderBy: { id: "desc" }, take: SHOWN }),
    prisma.auditLog.count({ where }),
    prisma.user.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const qs = auditQuery(filter);
  const filtered = qs.length > 0;

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Append-only record of changes. Entries cannot be edited or deleted by the app."
        back={{ href: "/settings", label: "Settings" }}
        actions={
          <a href={`/api/audit/export${qs ? `?${qs}` : ""}`} className={buttonClass("secondary")}>
            <Download className="size-4" aria-hidden="true" /> Export CSV
          </a>
        }
      />
      <form className="mb-4 grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6" role="search" aria-label="Search the audit log">
        <div className="lg:col-span-2">
          <label htmlFor="q" className="mb-1 block text-xs font-semibold text-ink-soft">
            Search
          </label>
          <input id="q" name="q" type="search" defaultValue={filter.q} maxLength={100} placeholder="Words in the summary or action" className={field} />
        </div>
        <div>
          <label htmlFor="type" className="mb-1 block text-xs font-semibold text-ink-soft">
            Type
          </label>
          <select id="type" name="type" defaultValue={filter.type} className={field}>
            <option value="">All types</option>
            {AUDIT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="actor" className="mb-1 block text-xs font-semibold text-ink-soft">
            Person
          </label>
          <select id="actor" name="actor" defaultValue={filter.actor} className={field}>
            <option value="">Anyone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="from" className="mb-1 block text-xs font-semibold text-ink-soft">
            From
          </label>
          <input id="from" name="from" type="date" defaultValue={filter.from} className={field} />
        </div>
        <div>
          <label htmlFor="to" className="mb-1 block text-xs font-semibold text-ink-soft">
            To
          </label>
          <input id="to" name="to" type="date" defaultValue={filter.to} className={field} />
        </div>
        <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-6">
          <button type="submit" className={buttonClass("primary")}>
            Search
          </button>
          {filtered && (
            <a href="/settings/audit" className="text-sm font-semibold text-brand-700 hover:underline">
              Clear
            </a>
          )}
          <p className="ml-auto text-sm text-muted" aria-live="polite">
            {total === 0 ? "No entries" : total > SHOWN ? `Latest ${SHOWN} of ${total} entries` : `${total} entr${total === 1 ? "y" : "ies"}`}
          </p>
        </div>
      </form>
      <Card>
        <ul className="divide-y divide-line">
          {entries.length === 0 && <li className="p-5 text-sm text-muted">No entries.</li>}
          {entries.map((e) => (
            <li key={e.id} className="px-4 py-3 sm:px-5">
              <p className="break-words text-sm font-semibold">{e.summary}</p>
              <p className="break-all text-xs text-muted">
                {formatDateTime(e.createdAt)} · {e.actor?.name ?? "System"} · {e.action}
                {e.ipAddress ? ` · ${e.ipAddress}` : ""}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
