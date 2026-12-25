import { io } from "next/cache";
import Link from "next/link";
import "@/app/report.css";
import { signedIn } from "@/components/page-boundary";
import { FilterChips } from "@/components/ui/chips";
import { Arrow, Icon } from "@/components/ui/icons";
import { ListBox } from "@/components/ui/list-box";
import { BackLink, Empty, PageBody, PageHeader } from "@/components/ui/page";
import { clockWords, dmy, fmt } from "@/i18n/format";
import { getDictionary, getLocale } from "@/i18n/server";
import { fyLabel } from "@/lib/fund-sums";
import { PERIODS, REPORTS, periodOf, readReportQuery, reportHref, shiftAt, type Period, type ReportKind, type ReportQuery } from "@/lib/report-params";
import { houseOf } from "@/lib/term";
import { istDateKey, todayKey, toInputDateTime } from "@/lib/time";
import { getMember } from "@/server/member";
import { PROGRAMMES_COUNTED, answersReport, daySheet, fundsReport, programmesReport } from "@/server/reports";
import { AnswersView, DaySheetView, FundsView, ProgrammesView } from "./parts";
import { PrintBar } from "./print-bar";

// റിപ്പോർട്ട് (app-17, REBUILD.md 3 and 14): one page. A list of four reports (day sheet,
// programmes, fund, answer times) with a period (month, year, term), each with PDF and Excel; a tap
// on a report shows it in full. PDF = the browser's "Save as PDF" of that view (the menu and the
// buttons are hidden when printing); Excel = /api/reports. A private programme is in none of it.
export default signedIn(async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  await io();
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const w = t.reports;
  const today = todayKey();
  const q = readReportQuery(await searchParams, today, false);
  const member = await getMember();
  const back = <BackLink href="/more" label={t.common.back} />;
  if (!member) {
    return (
      <>
        <PageHeader title={w.title} leading={back} />
        <PageBody>
          <Empty>{w.noTerm}</Empty>
          <Link href="/setup" className="btn-big btn-sec">
            {w.openSetup}
          </Link>
        </PageBody>
      </>
    );
  }
  const term = { from: member.from, to: member.to };
  const period = periodOf(q.p, q.at, today, term);
  if (!period) return null;
  const when = periodName(period, t);

  if (q.r) {
    const now = new Date();
    const title = w.cards[q.r].title;
    const sheet = { p: q.p, at: q.at, d: q.d };
    return (
      <>
        <PageHeader title={title} leading={<BackLink href={reportHref("/reports", sheet, today)} label={w.back} />} />
        <PageBody>
          <PrintBar label={w.print} hint={w.printHint} auto={q.print} />
          <header className="rep-title">
            <h2>{title}</h2>
            <p>
              {member.name} · {t.member.titles[houseOf(member.post)]}
            </p>
            {q.r === "day" ? null : <p>{when}</p>}
            <p className="rep-made">{fmt(w.madeOn, { date: `${dmy(istDateKey(now))}, ${clockWords(toInputDateTime(now).slice(11, 16), locale, { am: t.prog.am, pm: t.prog.pm, parts: t.dayPart })}` })}</p>
          </header>
          {q.r === "day" ? <DaySheetView d={await daySheet(q.d, now)} t={t} locale={locale} /> : null}
          {q.r === "programmes" ? <ProgrammesView r={await programmesReport(period, now)} t={t} locale={locale} cap={PROGRAMMES_COUNTED} /> : null}
          {q.r === "funds" ? <FundsView r={await fundsReport(period, term, today)} t={t} whole={q.p === "term"} fy={fyLabel(period.fy)} /> : null}
          {q.r === "answers" ? <AnswersView a={await answersReport(period)} t={t} /> : null}
          <div className="rep-actions rep-noprint">
            <a className="btn-big btn-sec" href={reportHref("/api/reports", { r: q.r, p: q.p, at: q.at, d: q.d }, today)} aria-label={fmt(w.openExcel, { report: title })}>
              {w.excel}
            </a>
          </div>
        </PageBody>
      </>
    );
  }

  const prev = shiftAt(q.p, q.at, -1);
  const next = shiftAt(q.p, q.at, 1);
  const href = (r: ReportKind | null, extra: Partial<ReportQuery> = {}) => reportHref("/reports", { r, p: q.p, at: q.at, d: q.d, ...extra }, today);
  return (
    <>
      <PageHeader title={w.title} leading={back} />
      <PageBody>
        <FilterChips label={w.periodLabel} current={q.p} chips={PERIODS.map((k) => ({ key: k, label: w.periods[k], href: reportHref("/reports", { p: k, at: q.at, d: q.d }, today) }))} />
        <div className="rep-when">
          {prev ? (
            <Link href={reportHref("/reports", { p: q.p, at: prev, d: q.d }, today)} replace scroll={false} aria-label={w.earlier}>
              <Icon name="prev" />
            </Link>
          ) : (
            <span style={{ width: 44 }} />
          )}
          <b>{when}</b>
          {next ? (
            <Link href={reportHref("/reports", { p: q.p, at: next, d: q.d }, today)} replace scroll={false} aria-label={w.later}>
              <Icon name="next" />
            </Link>
          ) : (
            <span style={{ width: 44 }} />
          )}
        </div>
        <ListBox className="rep-box">
          {REPORTS.map((r) => {
            const card = w.cards[r];
            return (
              <section key={r} className="rep-card" aria-label={card.title}>
                <Link href={href(r)} className="rep-card-head" prefetch={false} aria-label={fmt(w.openReport, { report: card.title })}>
                  <span>
                    <b>{card.title}</b>
                    <small>{card.note}</small>
                  </span>
                  <Arrow />
                </Link>
                {r === "day" ? (
                  <form method="get" action="/reports" className="rep-day">
                    {q.p !== "month" ? <input type="hidden" name="p" value={q.p} /> : null}
                    {q.at !== today ? <input type="hidden" name="at" value={q.at} /> : null}
                    <label>
                      {w.day}
                      <input type="date" name="d" defaultValue={q.d} min="2000-01-01" max="2100-12-31" required />
                    </label>
                    <button type="submit" className="btn-big btn-sec">
                      {w.show}
                    </button>
                  </form>
                ) : null}
                <div className="rep-btns">
                  <Link href={href(r, { print: true })} className="btn-big btn-sec" prefetch={false} aria-label={fmt(w.openPdf, { report: card.title })}>
                    {w.pdf}
                  </Link>
                  <a href={reportHref("/api/reports", { r, p: q.p, at: q.at, d: q.d }, today)} className="btn-big btn-sec" aria-label={fmt(w.openExcel, { report: card.title })}>
                    {w.excel}
                  </a>
                </div>
              </section>
            );
          })}
        </ListBox>
      </PageBody>
    </>
  );
});

/** "December 2026", "2026-27 (April to March)" or "01/06/2024 – 31/05/2029". */
function periodName(p: Period, t: Awaited<ReturnType<typeof getDictionary>>): string {
  if (p.kind === "month") return `${t.months[Number(p.from.slice(5, 7)) - 1]} ${p.from.slice(0, 4)}`;
  if (p.kind === "year") return fmt(t.reports.yearName, { fy: fyLabel(p.fy) });
  return fmt(t.reports.termName, { from: dmy(p.from), to: dmy(p.to) });
}
