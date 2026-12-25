import { suspended } from "@/components/page-boundary";
import { io } from "next/cache";
import Link from "next/link";
import { AddButton } from "@/components/ui/add-button";
import { PersonIcon } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { Empty, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { Tabs } from "@/components/ui/tabs";
import { Timeline, TimelineItem } from "@/components/ui/timeline";
import { AskCard, NowCard } from "@/components/ui/tint-card";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt } from "@/i18n/format";
import { getDictionary, getLocale } from "@/i18n/server";
import { WhereNow } from "@/components/where-now";
import { SAMPLE } from "../sample";
import { dayLabel, statusText, timeParts } from "../words";

// ഇന്ന് with two tabs (owner, 24 Dec): the day itself, and what waits for an answer.
// The second tab holds the programmes to mark, invitations, promises due, files not moving and
// the notices, so the first stays simple.
export default suspended(async function PartsToday({ searchParams }: PageProps<"/parts/today">) {
  // The date is read at request time (IST today), never at build time.
  await io();
  const t = await getDictionary();
  const tab = (await searchParams).tab === "answers" ? "answers" : "day";
  const today = dayLabel(t, 0);
  const waiting = 4;
  return (
    <>
      <PageHeader
        title={t.today.title}
        small={`${today.date} · ${today.weekday}`}
        where={<WhereNow where={{ states: [], near: [], delhi: false, kind: (await searchParams).where === "delhi" ? "parliament" : "kerala", place: (await searchParams).where === "delhi" ? "ന്യൂഡൽഹി" : "കൊല്ലം", when: (await getLocale()) === "ml" ? "5 മിനിറ്റ് മുമ്പ്" : "5 minutes ago", next: SAMPLE.find((x) => x.status === "next")?.title }} />}
        leading={
          <Link href="/profile" className="avatar-btn press" aria-label={t.common.profile}>
            <span className="avatar" style={{ width: 36, height: 36 }}>
              <PersonIcon />
            </span>
          </Link>
        }
      >
        <div className="head-row split-tabs">
          <Tabs
            label={t.today.tabs}
            current={tab}
            tabs={[
              { key: "day", label: t.today.tabProgrammes, href: "/parts/today" },
              { key: "answers", label: t.today.replies, href: "/parts/today?tab=answers", count: waiting },
            ]}
          />
        </div>
      </PageHeader>
      <PageBody>
        {/* Phone: the tab chooses one part. Wide screen: the day on the left, the answers beside it. */}
        <div className="split">
          <section data-tab-off={tab !== "day" || undefined}>
            <Day t={t} />
          </section>
          <aside data-tab-off={tab !== "answers" || undefined} aria-label={t.today.replies}>
            <SectionTitle className="split-aside-title">
              {t.today.replies} <span className="tab-count">{waiting}</span>
            </SectionTitle>
            <Answers t={t} />
          </aside>
        </div>
      </PageBody>
      <AddButton href="/programmes/new" label={t.common.addProgramme} />
    </>
  );
});

function Day({ t }: { t: Dictionary }) {
  const list = SAMPLE.filter((p) => p.day === 0);
  const next = list.find((p) => p.status === "next")!;
  const nt = timeParts(t, next.start);
  const tomorrow = SAMPLE.filter((p) => p.day === 1);
  const first = timeParts(t, tomorrow[0].start);
  return (
    <>
      <NowCard
        status="next"
        href="/parts"
        kicker={`${t.today.next} · ${fmt(t.today.left, { time: "7:04" })}`}
        title={next.title}
        lines={
          <>
            <em>
              {nt.part} {nt.time} · {next.place}
            </em>
            <em className="strong">{fmt(t.today.leaveAt, { time: "5:00" })} · ഡ്രൈവർ 1</em>
          </>
        }
        actions={
          <>
            <a href="https://www.google.com/maps/search/?api=1&query=Sasthamcotta" target="_blank" rel="noopener noreferrer">
              {t.today.directions}
            </a>
            <a href="tel:0474555010">{t.today.call}</a>
          </>
        }
      />
      <div className="mt-[18px]">
        <Timeline>
          {list.map((p) => {
            const tp = timeParts(t, p.start);
            return <TimelineItem key={p.id} href="/parts" status={p.status} time={tp.time} part={tp.part} title={p.title} place={p.place} statusText={statusText(t, p)} />;
          })}
        </Timeline>
      </div>
      <ListBox className="mt-[14px]">
        <ListRow href="/parts" title={t.today.tomorrow} note={fmt(t.today.tomorrowCount, { n: tomorrow.length, time: `${first.part} ${first.time}` })} />
      </ListBox>
      <Note>{t.common.sample}</Note>
    </>
  );
}

function Answers({ t }: { t: Dictionary }) {
  const asks = SAMPLE.filter((p) => p.status === "ask");
  if (asks.length === 0) return <Empty>{t.today.nothingWaits}</Empty>;
  return (
    <>
      {asks.map((p) => (
        <AskCard
          key={p.id}
          href="/parts"
          kicker={`${dayLabel(t, p.day).short} ${timeParts(t, p.start).part} · ${t.today.attendedQ}`}
          title={p.title}
          actions={
            <>
              <button type="button">{t.today.attended}</button>
              <button type="button">{t.today.notAttended}</button>
            </>
          }
        />
      ))}
      <ListBox small className="mt-[14px]">
        <ListRow href="/parts/programmes" dot="next" title={fmt(t.today.invitesToDecide, { n: 2 })} />
        <ListRow href="/todo" dot="ask" title="ലൈബ്രറിക്ക് പുസ്തകം: അപേക്ഷ വാങ്ങണം" note="ഉറപ്പ് · 24/12" />
        <ListRow href="/fund" dot="ask" title="മീനാറ ഇൻഡോർ സ്റ്റേഡിയം" note="ഫയൽ 8 ദിവസമായി നീങ്ങുന്നില്ല" />
      </ListBox>
      <Note>{t.common.sample}</Note>
    </>
  );
}
