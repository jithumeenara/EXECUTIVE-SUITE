import type { Metadata } from "next";
import { Download } from "lucide-react";
import { ButtonLink, Card, CardBody, CardHeader, EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { formatPaise } from "@/lib/labels";
import { resolveExecutive } from "@/server/executives";
import { expenseReport, readMonth } from "@/server/reports";
import { BarList, Figures, MonthBar, ReportTabs, monthShort } from "../parts";

export const metadata: Metadata = { title: "Expenses" };

export default async function ExpenseReportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser(MANAGERS);
  const [sp, dict, locale] = await Promise.all([searchParams, getDictionary(), getLocale()]);
  const t = dict.reports;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title={t.addProfile} action={<ButtonLink href="/settings/executives/new">{t.addExecutive}</ButtonLink>} />;

  const monthKey = readMonth(sp.month);
  const r = await expenseReport(executive.id, monthKey, { role: user.role, anAdmin: (await getDictionary()).common.anAdmin });
  const file = (format: "csv" | "xlsx") => `/api/reports/expenses?month=${monthKey}&exec=${executive.id}&format=${format}`;
  const category = (k: string) => t.expenses.categories[k as keyof typeof t.expenses.categories] ?? k;

  return (
    <>
      <PageHeader
        title={t.tabs.expenses}
        description={t.expenses.description}
        actions={
          <>
            <a href={file("csv")} className={buttonClass("secondary")}>
              <Download className="size-4" aria-hidden="true" /> {t.expenses.csv}
            </a>
            <a href={file("xlsx")} className={buttonClass("secondary")}>
              <Download className="size-4" aria-hidden="true" /> {t.expenses.xlsx}
            </a>
          </>
        }
      />
      <ReportTabs active="expenses" exec={executive.id} month={monthKey} t={t} />
      <MonthBar path="/reports/expenses" monthKey={monthKey} exec={executive.id} executives={executives} locale={locale} t={t} />

      <Figures
        label={t.tabs.expenses}
        items={[
          { label: t.expenses.total, value: formatPaise(r.totalPaise) },
          { label: t.expenses.count, value: String(r.count) },
          { label: t.expenses.pending, value: String(r.pending) },
        ]}
      />
      {r.pending > 0 && <p className="-mt-2 mb-5 text-sm text-muted">{fmt(t.expenses.pendingNote, { n: r.pending })}</p>}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title={t.expenses.byCategory} />
          <CardBody>
            {r.byCategory.length === 0 ? (
              <p className="text-sm text-muted">{t.expenses.empty}</p>
            ) : (
              <BarList label={t.expenses.byCategory} rows={r.byCategory.map((c) => ({ key: c.key, name: category(c.key), value: c.paise, text: formatPaise(c.paise), note: fmt(t.expenses.items, { n: c.count }) }))} />
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t.expenses.byPerson} />
          <CardBody>
            {r.byPerson.length === 0 ? (
              <p className="text-sm text-muted">{t.expenses.empty}</p>
            ) : (
              <BarList
                label={t.expenses.byPerson}
                rows={r.byPerson.map((p, i) => ({ key: `${p.kind}-${i}`, name: p.kind === "office" ? t.expenses.office : p.name || t.expenses.unknownPerson, value: p.paise, text: formatPaise(p.paise), note: fmt(t.expenses.items, { n: p.count }) }))}
              />
            )}
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title={t.expenses.byMonth} description={t.expenses.byMonthHint} />
          <CardBody>
            <BarList label={t.expenses.byMonth} rows={r.byMonth.map((m) => ({ key: m.key, name: `${monthShort(m.key, locale)} ${m.key.slice(0, 4)}`, value: m.paise, text: formatPaise(m.paise), note: fmt(t.expenses.items, { n: m.count }) }))} />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
