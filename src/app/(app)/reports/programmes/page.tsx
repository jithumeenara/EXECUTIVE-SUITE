import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { Alert, Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { fmt } from "@/i18n";
import { shortDate } from "@/i18n/dates";
import { getDictionary, getLocale } from "@/i18n/server";
import { PROGRAMME_STATUS, PROGRAMME_STATUSES } from "@/lib/labels";
import { formatTime } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { EXPORT_MAX_ROWS, PAGE_SIZE, countProgrammes, findProgrammes, parseProgrammeFilter, type ProgrammeFilter } from "@/server/reports";
import { ReportTabs } from "../parts";

export const metadata: Metadata = { title: "Programme history" };

const field = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 font-medium focus:border-brand-600 focus:outline-none";

function query(exec: string, f: ProgrammeFilter, extra: Record<string, string> = {}) {
  const qs = new URLSearchParams({ exec, from: f.from, to: f.to });
  for (const s of f.statuses) qs.append("status", s);
  if (f.q) qs.set("q", f.q);
  for (const [k, v] of Object.entries(extra)) qs.set(k, v);
  return qs.toString();
}

export default async function ProgrammeHistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser(MANAGERS);
  const [sp, dict, locale] = await Promise.all([searchParams, getDictionary(), getLocale()]);
  const t = dict.reports;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title={t.addProfile} action={<ButtonLink href="/settings/executives/new">{t.addExecutive}</ButtonLink>} />;

  const parsed = parseProgrammeFilter(sp);
  const filter = parsed.filter;
  const total = parsed.ok ? await countProgrammes(executive.id, filter, user) : 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(filter.page, pages);
  const rows = parsed.ok && total > 0 ? await findProgrammes(executive.id, filter, { skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }, user) : [];
  const file = (format: "csv" | "xlsx") => `/api/reports/programmes?${query(executive.id, filter, { format })}`;

  return (
    <>
      <PageHeader title={t.tabs.programmes} description={t.programmes.description} />
      <ReportTabs active="programmes" exec={executive.id} t={t} />

      {/* A plain GET form: it only changes the address, nothing is saved. */}
      <form method="get" className="mb-5 grid gap-3 rounded-card border border-line bg-surface p-4 shadow-card sm:grid-cols-2 lg:grid-cols-4">
        {executives.length > 1 ? (
          <label className="grid gap-1 text-sm font-semibold">
            {t.executive}
            <select name="exec" defaultValue={executive.id} className={field}>
              {executives.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="exec" value={executive.id} />
        )}
        <label className="grid gap-1 text-sm font-semibold">
          {t.programmes.from}
          <input type="date" name="from" defaultValue={filter.from} required className={field} />
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          {t.programmes.to}
          <input type="date" name="to" defaultValue={filter.to} required className={field} />
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          {t.programmes.place}
          <input type="text" name="q" defaultValue={filter.q} maxLength={100} placeholder={t.programmes.placeHint} className={field} />
        </label>
        <fieldset className="sm:col-span-2 lg:col-span-4">
          <legend className="mb-1 text-sm font-semibold">{t.programmes.status}</legend>
          <div className="flex flex-wrap gap-2">
            {PROGRAMME_STATUSES.map((s) => (
              <label key={s} className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-line px-3 text-sm font-medium has-[:checked]:border-brand-200 has-[:checked]:bg-brand-50 has-[:checked]:text-brand-700 pointer-coarse:min-h-[44px]">
                <input type="checkbox" name="status" value={s} defaultChecked={filter.statuses.includes(s)} className="size-4 accent-brand-600" />
                {dict.status[s]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
          <button type="submit" className={buttonClass("primary")}>
            {t.programmes.show}
          </button>
          <Link href={`/reports/programmes?exec=${executive.id}`} className={buttonClass("secondary")}>
            {t.programmes.clear}
          </Link>
        </div>
      </form>

      {!parsed.ok && <Alert tone="danger">{t.programmes.errors[parsed.error]}</Alert>}

      {parsed.ok && (
        <Card>
          <CardHeader
            title={total === 1 ? t.programmes.countOne : fmt(t.programmes.count, { n: total })}
            description={total > 0 ? t.programmes.contactsNote : undefined}
            action={
              total > 0 && total <= EXPORT_MAX_ROWS ? (
                <div className="flex gap-2">
                  <a href={file("csv")} className={buttonClass("secondary", "sm")} aria-label={`${t.programmes.download} ${t.programmes.csv}`}>
                    <Download className="size-4" aria-hidden="true" /> {t.programmes.csv}
                  </a>
                  <a href={file("xlsx")} className={buttonClass("secondary", "sm")} aria-label={`${t.programmes.download} ${t.programmes.xlsx}`}>
                    <Download className="size-4" aria-hidden="true" /> {t.programmes.xlsx}
                  </a>
                </div>
              ) : undefined
            }
          />
          <CardBody>
            {total === 0 ? (
              <div>
                <p className="font-semibold">{t.programmes.empty}</p>
                <p className="text-sm text-muted">{t.programmes.emptyHint}</p>
              </div>
            ) : (
              <>
                {total > EXPORT_MAX_ROWS && <Alert tone="warning">{fmt(t.programmes.tooMany, { n: total, max: EXPORT_MAX_ROWS })}</Alert>}
                <ul className="divide-y divide-line" aria-label={t.programmes.list}>
                  {rows.map((p) => (
                    <li key={p.id} className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr_auto] sm:items-start sm:gap-4">
                      <p className="text-sm tabular-nums text-muted">
                        {shortDate(p.officialStart, locale)}
                        <br />
                        {formatTime(p.officialStart)}–{formatTime(p.officialEnd)}
                      </p>
                      <div className="min-w-0 text-sm">
                        <Link href={`/programmes/${p.id}`} className="break-words text-base font-semibold text-brand-700 hover:underline">
                          {p.title}
                        </Link>
                        <p className="break-words text-muted">{[p.venue?.name, p.venue?.district].filter(Boolean).join(", ") || t.noPlace}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={PROGRAMME_STATUS[p.status].tone}>{dict.status[p.status]}</Badge>
                        {p.minutesAdded > 0 && <span className="text-xs font-semibold tabular-nums text-warning-600">{fmt(t.programmes.plus, { n: p.minutesAdded })}</span>}
                      </div>
                    </li>
                  ))}
                </ul>
                {pages > 1 && (
                  <nav className="mt-4 flex items-center justify-between gap-2" aria-label={t.programmes.page.replace("{page}", String(page)).replace("{pages}", String(pages))}>
                    {page > 1 ? (
                      <Link href={`/reports/programmes?${query(executive.id, filter, { page: String(page - 1) })}`} className={buttonClass("secondary", "sm")}>
                        {t.programmes.prev}
                      </Link>
                    ) : (
                      <span />
                    )}
                    <span className="text-sm tabular-nums text-muted">{fmt(t.programmes.page, { page, pages })}</span>
                    {page < pages ? (
                      <Link href={`/reports/programmes?${query(executive.id, filter, { page: String(page + 1) })}`} className={buttonClass("secondary", "sm")}>
                        {t.programmes.next}
                      </Link>
                    ) : (
                      <span />
                    )}
                  </nav>
                )}
              </>
            )}
          </CardBody>
        </Card>
      )}
    </>
  );
}
