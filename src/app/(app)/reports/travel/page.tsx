import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardBody, CardHeader, EmptyState, PageHeader, ButtonLink } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import type { Punctuality, TripStats } from "@/lib/delay-stats";
import { resolveExecutive } from "@/server/executives";
import { readMonth, travelReport } from "@/server/reports";
import { Figures, MonthBar, ReportTabs, StatRows, minutesText, type R } from "../parts";

export const metadata: Metadata = { title: "Travel and delays" };

function punctualityCells(p: Punctuality, t: R) {
  return [
    { label: t.travel.onTime, value: p.onTime },
    { label: t.travel.late, value: p.late },
    { label: t.travel.notMarked, value: p.notMarked },
    { label: t.travel.avgLate, value: minutesText(p.avgLate, t) },
    { label: t.travel.longest, value: minutesText(p.longest, t) },
  ];
}

function tripRows(list: { key: string; stats: TripStats }[], name: (k: string) => string, t: R) {
  return list.map((g) => ({
    key: g.key,
    name: name(g.key),
    cells: [
      { label: t.travel.trips, value: g.stats.trips },
      { label: t.travel.departures + ": " + t.travel.late, value: `${g.stats.departure.late} / ${g.stats.departure.onTime + g.stats.departure.late}` },
      { label: t.travel.arrivals + ": " + t.travel.late, value: `${g.stats.arrival.late} / ${g.stats.arrival.onTime + g.stats.arrival.late}` },
    ],
  }));
}

export default async function TravelReportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser(MANAGERS);
  const [sp, dict, locale] = await Promise.all([searchParams, getDictionary(), getLocale()]);
  const t = dict.reports;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title={t.addProfile} action={<ButtonLink href="/settings/executives/new">{t.addExecutive}</ButtonLink>} />;

  const monthKey = readMonth(sp.month);
  const { trips, programmes } = await travelReport(executive.id, monthKey, user);
  const total = trips.total;

  return (
    <>
      <PageHeader title={t.tabs.travel} description={t.travel.description} />
      <ReportTabs active="travel" exec={executive.id} month={monthKey} t={t} />
      <MonthBar path="/reports/travel" monthKey={monthKey} exec={executive.id} executives={executives} locale={locale} t={t} />

      {total.trips === 0 ? (
        <EmptyState title={t.travel.empty} />
      ) : (
        <>
          <Figures
            label={t.tabs.travel}
            items={[
              { label: t.travel.trips, value: String(total.trips) },
              { label: t.travel.distance, value: fmt(t.km, { n: Math.round(total.km) }) },
              { label: t.travel.travelTime, value: minutesText(total.travelMinutes, t) },
              { label: t.travel.late, value: `${total.departure.late + total.arrival.late}` },
            ]}
          />
          <div className="mb-5 grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title={t.travel.departures} />
              <CardBody>
                <StatRows columns={3} rows={[{ key: "d", name: `${t.travel.trips}: ${total.trips}`, cells: punctualityCells(total.departure, t) }]} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title={t.travel.arrivals} />
              <CardBody>
                <StatRows columns={3} rows={[{ key: "a", name: `${t.travel.trips}: ${total.trips}`, cells: punctualityCells(total.arrival, t) }]} />
              </CardBody>
            </Card>
          </div>
          <div className="mb-5 grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title={t.travel.byMode} />
              <CardBody>
                <StatRows rows={tripRows(trips.byMode, (k) => dict.staffDay.modes[k as keyof typeof dict.staffDay.modes] ?? k, t)} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title={t.travel.byDriver} />
              <CardBody>{trips.byDriver.length === 0 ? <p className="text-sm text-muted">{t.travel.noDriver}</p> : <StatRows rows={tripRows(trips.byDriver, (k) => k, t)} />}</CardBody>
            </Card>
          </div>
        </>
      )}

      <Card>
        <CardHeader title={t.travel.programmes} />
        <CardBody className="space-y-4">
          {programmes.total === 0 ? (
            <p className="text-sm text-muted">{t.travel.noProgrammes}</p>
          ) : (
            <>
              <StatRows
                columns={4}
                rows={[
                  {
                    key: "p",
                    name: fmt(t.programmes.count, { n: programmes.total }),
                    cells: [
                      { label: t.travel.started, value: programmes.started },
                      { label: t.travel.lateStarts, value: programmes.lateStarts },
                      { label: t.travel.ranOver, value: programmes.ranOver },
                      { label: t.travel.minutesAdded, value: `${minutesText(programmes.ranOverMinutes, t)} (${t.travel.longestOver}: ${minutesText(programmes.longestOver, t)})` },
                    ],
                  },
                ]}
              />
              {programmes.lateRows.length > 0 && (
                <div>
                  <h2 className="mb-1 text-sm font-semibold">{t.travel.lateList}</h2>
                  <ul className="divide-y divide-line">
                    {programmes.lateRows.slice(0, 25).map((r) => (
                      <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                        <Link href={`/programmes/${r.id}`} className="min-w-0 break-words font-medium text-brand-700 hover:underline">
                          {r.title}
                        </Link>
                        <span className="tabular-nums text-muted">{fmt(t.travel.lateBy, { time: minutesText(r.minutes, t) })}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </CardBody>
      </Card>
    </>
  );
}
