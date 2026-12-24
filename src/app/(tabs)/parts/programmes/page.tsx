import { suspended } from "@/components/page-boundary";
import { io } from "next/cache";
import { AddButton } from "@/components/ui/add-button";
import { FilterChips } from "@/components/ui/chips";
import { PageBody, PageHeader } from "@/components/ui/page";
import { DateHead, Timeline, TimelineItem } from "@/components/ui/timeline";
import { getDictionary } from "@/i18n/server";
import { SAMPLE } from "../sample";
import { dayLabel, statusText, timeParts } from "../words";

// പരിപാടികൾ (app-03): search, status chips that scroll sideways, cards grouped by date.
export default suspended(async function PartsProgrammes({ searchParams }: PageProps<"/parts/programmes">) {
  // The date is read at request time (IST today), never at build time.
  await io();
  const t = await getDictionary();
  const f = String((await searchParams).f ?? "next");
  const chips = [
    { key: "next", label: t.programmes.upcoming, dot: "next" as const },
    { key: "inv", label: t.programmes.invitations, dot: "next" as const, count: 2 },
    { key: "ask", label: t.status.ask, dot: "ask" as const },
    { key: "done", label: t.statusShort.done, dot: "done" as const },
    { key: "put", label: t.statusShort.put, dot: "put" as const },
    { key: "no", label: t.statusShort.no, dot: "no" as const },
    { key: "all", label: t.programmes.all },
  ].map((c) => ({ ...c, href: `/parts/programmes?f=${c.key}` }));
  const rows = SAMPLE.filter((p) => f === "all" || p.status === f);
  const days = [...new Set(rows.map((p) => p.day))].sort((a, b) => (f === "next" ? a - b : b - a));
  return (
    <>
      <PageHeader title={t.programmes.title}>
        <input className="search" type="search" aria-label={t.programmes.searchLabel} placeholder={t.programmes.search} />
        <FilterChips label={t.programmes.filters} chips={chips} current={f} />
      </PageHeader>
      <PageBody>
        {days.length === 0 ? <div className="empty">{t.common.none}</div> : null}
        {days.map((d) => {
          const l = dayLabel(t, d);
          return (
            <section key={d}>
              <DateHead date={l.date} rest={d === 0 ? `${l.weekday} · ${t.programmes.todayMark}` : l.weekday} today={d === 0} />
              <Timeline flat>
                {rows
                  .filter((p) => p.day === d)
                  .map((p) => {
                    const tp = timeParts(t, p.start);
                    return <TimelineItem key={p.id} flat href="/parts" status={p.status} time={tp.time} part={tp.part} title={p.title} place={p.place} statusText={statusText(t, p)} />;
                  })}
              </Timeline>
            </section>
          );
        })}
      </PageBody>
      <AddButton href="/programmes/new" label={t.common.addProgramme} />
    </>
  );
});
