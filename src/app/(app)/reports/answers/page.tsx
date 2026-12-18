import type { Metadata } from "next";
import { ButtonLink, Card, CardBody, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { getDictionary, getLocale } from "@/i18n/server";
import { resolveExecutive } from "@/server/executives";
import { answersReport, readMonth } from "@/server/reports";
import { MonthBar, ReportTabs, StatRows, minutesText } from "../parts";

export const metadata: Metadata = { title: "Answer times" };

export default async function AnswerTimesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser(MANAGERS);
  const [sp, dict, locale] = await Promise.all([searchParams, getDictionary(), getLocale()]);
  const t = dict.reports;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title={t.addProfile} action={<ButtonLink href="/settings/executives/new">{t.addExecutive}</ButtonLink>} />;

  const monthKey = readMonth(sp.month);
  const r = await answersReport(executive.id, monthKey, user.role);
  const kind = (k: string) => t.answers.kinds[k as keyof typeof t.answers.kinds] ?? k;

  return (
    <>
      <PageHeader title={t.tabs.answers} description={t.answers.description} />
      <ReportTabs active="answers" exec={executive.id} month={monthKey} t={t} />
      <MonthBar path="/reports/answers" monthKey={monthKey} exec={executive.id} executives={executives} locale={locale} t={t} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title={t.answers.questions} />
          <CardBody>
            {r.answers.length === 0 ? (
              <p className="text-sm text-muted">{t.answers.empty}</p>
            ) : (
              <StatRows
                rows={r.answers.map((a, i) => ({
                  key: `${a.person}-${a.kind}-${i}`,
                  name: `${a.person || t.answers.unknown} · ${kind(a.kind)}`,
                  cells: [
                    { label: t.answers.count, value: a.count },
                    { label: t.answers.median, value: minutesText(a.median, t) },
                    { label: t.answers.longest, value: minutesText(a.longest, t) },
                  ],
                }))}
              />
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t.answers.approvals} description={t.answers.approvalsHint} />
          <CardBody>
            {r.approvers.length === 0 ? (
              <p className="text-sm text-muted">{t.answers.approvalsEmpty}</p>
            ) : (
              <StatRows
                rows={r.approvers.map((a, i) => ({
                  key: `${a.key}-${i}`,
                  name: a.key || t.answers.unknown,
                  cells: [
                    { label: t.answers.decided, value: a.count },
                    { label: t.answers.median, value: minutesText(a.median, t) },
                    { label: t.answers.longest, value: minutesText(a.longest, t) },
                  ],
                }))}
              />
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
