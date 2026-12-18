import type { Metadata } from "next";
import { Download } from "lucide-react";
import { ButtonLink, Card, CardBody, CardHeader, EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { formatPaise, PROGRAMME_STATUSES } from "@/lib/labels";
import { fmt } from "@/i18n";
import { monthName } from "@/i18n/dates";
import { getDictionary, getLocale } from "@/i18n/server";
import { istMonthRange } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { readMonth, summaryReport } from "@/server/reports";
import { Figures, MonthBar, ReportTabs, minutesText, monthShort } from "./parts";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const user = await requireUser(MANAGERS);
  const [sp, dict, locale] = await Promise.all([searchParams, getDictionary(), getLocale()]);
  const t = dict.reports;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title={t.addProfile} action={<ButtonLink href="/settings/executives/new">{t.addExecutive}</ButtonLink>} />;

  const monthKey = readMonth(sp.month);
  const month = istMonthRange(monthKey);
  const s = await summaryReport(executive.id, monthKey, user);
  const total = Object.values(s.byStatus).reduce((a, n) => a + (n ?? 0), 0);
  const maxTrend = Math.max(1, ...s.trend.map((x) => x.n));
  const longMonth = (key: string) => monthName(+key.slice(0, 4), +key.slice(5) - 1, locale);

  return (
    <>
      <PageHeader
        title={t.title}
        description={t.summary.description}
        actions={
          <a href={`/api/reports/programmes?month=${monthKey}&exec=${executive.id}`} className={buttonClass("secondary")}>
            <Download className="size-4" aria-hidden="true" /> {t.summary.csv}
          </a>
        }
      />
      <ReportTabs active="summary" exec={executive.id} month={monthKey} t={t} />
      <MonthBar path="/reports" monthKey={monthKey} exec={executive.id} executives={executives} locale={locale} t={t} />

      <Figures
        label={t.summary.keyFigures}
        items={[
          { label: t.summary.programmes, value: String(total) },
          { label: t.summary.completed, value: String(s.byStatus.COMPLETED ?? 0) },
          { label: t.summary.travelTime, value: minutesText(s.travelMinutes, t) + (s.km ? ` · ${fmt(t.km, { n: Math.round(s.km) })}` : "") },
          { label: t.summary.expenses, value: formatPaise(s.expensePaise) },
        ]}
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={t.summary.perMonth} description={t.summary.perMonthHint} />
          <CardBody>
            <div className="flex h-56 items-end gap-3 sm:gap-6" role="img" aria-label={s.trend.map((x) => `${longMonth(x.key)}: ${x.n}`).join(", ")}>
              {s.trend.map((x) => (
                <div key={x.key} className="flex flex-1 flex-col items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums">{x.n}</span>
                  <div className={`w-full max-w-14 rounded-t-md ${x.key === monthKey ? "bg-brand-600" : "bg-brand-200"}`} style={{ height: `${Math.max(4, (x.n / maxTrend) * 170)}px` }} />
                  <span className="text-xs text-muted">{monthShort(x.key, locale)}</span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t.summary.statusTitle} description={monthName(month.year, month.month, locale)} />
          <CardBody>
            {total === 0 ? (
              <p className="text-sm text-muted">{t.summary.noProgrammes}</p>
            ) : (
              <ul className="divide-y divide-line">
                {PROGRAMME_STATUSES.filter((st) => (s.byStatus[st] ?? 0) > 0).map((st) => (
                  <li key={st} className="flex justify-between py-2.5 text-sm">
                    <span className="font-medium">{dict.status[st]}</span>
                    <span className="font-bold tabular-nums text-brand-700">{s.byStatus[st]}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
