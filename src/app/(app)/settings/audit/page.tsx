import type { Metadata } from "next";
import { Download } from "lucide-react";
import { Card, PageHeader, buttonClass } from "@/components/ui";
import { SYSTEM_ADMINS, requireUser } from "@/lib/authz";
import { visibleAccounts } from "@/lib/hidden-admin";
import { auditVisibleTo } from "@/server/hidden-admin";
import { prisma } from "@/lib/db";
import { AUDIT_TYPES, auditQuery, auditWhere, parseAuditFilter } from "@/lib/audit-filter";
import { formatTime } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate } from "@/i18n/dates";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).admin.audit.title };
}

const SHOWN = 300;
const field = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm focus:border-brand-600 focus:outline-none";

export default async function AuditPage({ searchParams }: PageProps<"/settings/audit">) {
  const [me, dict, locale] = await Promise.all([requireUser(SYSTEM_ADMINS), getDictionary(), getLocale()]);
  const t = dict.admin.audit;
  const dt = (d: Date) => `${shortDate(d, locale)}, ${formatTime(d)}`;
  const sp = await searchParams;
  const filter = parseAuditFilter((k) => sp[k]);
  const where = { AND: [auditWhere(filter), await auditVisibleTo(me.role)] };
  const [entries, total, people] = await Promise.all([
    prisma.auditLog.findMany({ where, include: { actor: { select: { name: true } } }, orderBy: { id: "desc" }, take: SHOWN }),
    prisma.auditLog.count({ where }),
    prisma.user.findMany({ where: { AND: [visibleAccounts(me.role)] }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const qs = auditQuery(filter);
  const filtered = qs.length > 0;

  return (
    <>
      <PageHeader
        title={t.title}
        description={t.desc}
        back={{ href: "/settings", label: t.back }}
        actions={
          <a href={`/api/audit/export${qs ? `?${qs}` : ""}`} className={buttonClass("secondary")}>
            <Download className="size-4" aria-hidden="true" /> {t.export}
          </a>
        }
      />
      <form className="mb-4 grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6" role="search" aria-label={t.searchAria}>
        <div className="lg:col-span-2">
          <label htmlFor="q" className="mb-1 block text-xs font-semibold text-ink-soft">
            {t.search}
          </label>
          <input id="q" name="q" type="search" defaultValue={filter.q} maxLength={100} placeholder={t.searchPlaceholder} className={field} />
        </div>
        <div>
          <label htmlFor="type" className="mb-1 block text-xs font-semibold text-ink-soft">
            {t.type}
          </label>
          <select id="type" name="type" defaultValue={filter.type} className={field}>
            <option value="">{t.allTypes}</option>
            {AUDIT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="actor" className="mb-1 block text-xs font-semibold text-ink-soft">
            {t.person}
          </label>
          <select id="actor" name="actor" defaultValue={filter.actor} className={field}>
            <option value="">{t.anyone}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="from" className="mb-1 block text-xs font-semibold text-ink-soft">
            {t.from}
          </label>
          <input id="from" name="from" type="date" defaultValue={filter.from} className={field} />
        </div>
        <div>
          <label htmlFor="to" className="mb-1 block text-xs font-semibold text-ink-soft">
            {t.to}
          </label>
          <input id="to" name="to" type="date" defaultValue={filter.to} className={field} />
        </div>
        <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-6">
          <button type="submit" className={buttonClass("primary")}>
            {t.search}
          </button>
          {filtered && (
            <a href="/settings/audit" className="text-sm font-semibold text-brand-700 hover:underline">
              {t.clear}
            </a>
          )}
          <p className="ml-auto text-sm text-muted" aria-live="polite">
            {total === 0 ? t.noEntries : total > SHOWN ? fmt(t.latest, { shown: SHOWN, total }) : total === 1 ? t.oneEntry : fmt(t.entries, { count: total })}
          </p>
        </div>
      </form>
      <Card>
        <ul className="divide-y divide-line">
          {entries.length === 0 && <li className="p-5 text-sm text-muted">{t.emptyList}</li>}
          {entries.map((e) => (
            <li key={e.id} className="px-4 py-3 sm:px-5">
              <p className="break-words text-sm font-semibold">{e.summary}</p>
              <p className="break-all text-xs text-muted">
                {dt(e.createdAt)} · {e.actor?.name ?? t.system} · {e.action}
                {e.ipAddress ? ` · ${e.ipAddress}` : ""}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
