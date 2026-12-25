import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { QuickForm } from "@/components/form";
import { signedIn } from "@/components/page-boundary";
import { AddButton } from "@/components/ui/add-button";
import { PersonIcon } from "@/components/ui/icons";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { Empty, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { Tabs } from "@/components/ui/tabs";
import { Timeline, TimelineItem } from "@/components/ui/timeline";
import { NowCard } from "@/components/ui/tint-card";
import { AlertAnswers } from "@/components/alert-answers";
import { WhereNow } from "@/components/where-now";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { clock12, clockWords, dayPart, dmy, fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { getDictionary, getLocale } from "@/i18n/server";
import type { CurrentUser } from "@/lib/authz";
import { weekday } from "@/lib/calendar";
import { cardStatusText } from "@/lib/card-words";
import { prisma } from "@/lib/db";
import { telDigits } from "@/lib/field-crypto";
import { durationText } from "@/lib/issue-text";
import { addDaysKey, formatTime, todayKey } from "@/lib/time";
import { markProgramme } from "@/app/(full)/programmes/actions";
import { alertCards } from "@/server/alert-cards";
import { getMember } from "@/server/member";
import { dayAnalysis } from "@/server/programme-plan";
import { cardsOfDay, countOpenInvitations, dueTodos, listCards, programmeFull, type ProgrammeCard } from "@/server/programmes";
import { tripView } from "@/server/trips";
import { whereNow } from "@/server/where";

// ഇന്ന് with two tabs (DECISIONS 6/7): the day itself, and what waits for an answer. On a wide
// screen both stand side by side. A new installation starts with the first setup.
export default signedIn(async function TodayPage({ searchParams, user }: PageProps<"/"> & { user: CurrentUser }) {
  const member = await getMember();
  if (!member) redirect("/setup");
  await io();
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const tab = (await searchParams).tab === "answers" ? "answers" : "day";
  const today = todayKey();
  const now = new Date();
  const me = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true, alertLabel: true } });
  const reader = { honorific: me.alertLabel === "executive" ? member.honorific : null, name: me.name, locale, outside: false };
  const [list, tomorrow, asks, invites, due, where, alerts] = await Promise.all([
    cardsOfDay(today, now),
    cardsOfDay(addDaysKey(today, 1), now),
    listCards("ask", "", now, 200),
    countOpenInvitations(),
    dueTodos(today),
    whereNow(locale),
    alertCards(now, reader),
  ]);
  const waiting = asks.length + invites + due.length + alerts.length;
  const photo = (
    <Link href="/profile" className="avatar-btn press" aria-label={t.common.profile}>
      <span className="avatar" style={{ width: 36, height: 36 }}>
        <PersonIcon />
      </span>
    </Link>
  );
  return (
    <>
      <PageHeader title={t.today.title} small={`${dmy(today)} · ${t.days[weekday(today)]}`} leading={photo} trailing={<WhereNow where={where} />}>
        <div className="head-row split-tabs">
          <Tabs
            label={t.today.tabs}
            current={tab}
            tabs={[
              { key: "day", label: t.today.tabProgrammes, href: "/" },
              { key: "answers", label: t.today.replies, href: "/?tab=answers", count: waiting },
            ]}
          />
        </div>
      </PageHeader>
      <PageBody>
        <div className="split">
          <section data-tab-off={tab !== "day" || undefined}>
            <Day t={t} locale={locale} list={list} tomorrow={tomorrow} today={today} now={now} />
          </section>
          <aside data-tab-off={tab !== "answers" || undefined} aria-label={t.today.replies}>
            <SectionTitle className="split-aside-title">
              {t.today.replies} {waiting ? <span className="tab-count">{waiting}</span> : null}
            </SectionTitle>
            <AlertAnswers items={alerts} />
            {waiting === 0 ? <Empty>{t.today.nothingWaits}</Empty> : null}
            {invites || due.length ? (
              <ListBox small className="alert-rows">
                {invites ? <ListRow href="/programmes?f=invitations" dot="next" title={invites === 1 ? t.today.oneToDecide : fmt(t.today.invitesToDecide, { n: invites })} /> : null}
                {due.map((x) => (
                  <ListRow key={x.id} href={x.programme ? `/programmes/${x.programme.id}` : "/todo"} dot="ask" title={x.text} note={fmt(t.today.promiseNote, { date: dmy(x.dueOn!).slice(0, 5) })} />
                ))}
              </ListBox>
            ) : null}
            {asks.length ? (
              <>
                <SectionTitle>{t.today.attendedQ}</SectionTitle>
                <div className="list-box small-rows ask-list">
                  {asks.slice(0, ASKS_SHOWN).map((p) => (
                    <AskRow key={p.id} t={t} p={p} today={today} />
                  ))}
                  {asks.length > ASKS_SHOWN ? (
                    <details>
                      <summary className="list-row">{fmt(t.today.moreAsks, { n: asks.length - ASKS_SHOWN })}</summary>
                      {asks.slice(ASKS_SHOWN).map((p) => (
                        <AskRow key={p.id} t={t} p={p} today={today} />
                      ))}
                    </details>
                  ) : null}
                </div>
              </>
            ) : null}
          </aside>
        </div>
      </PageBody>
      <AddButton href="/programmes/new?back=/" label={t.common.addProgramme} />
    </>
  );
});

/** So many are shown at once; the rest open with one tap. */
const ASKS_SHOWN = 5;

/** "Attended?" as one plain row: many of them stay calm, and one tap answers. */
function AskRow({ t, p, today }: { t: Dictionary; p: ProgrammeCard; today: string }) {
  const mark = (to: "attended" | "missed", word: string, full: string) => (
    <QuickForm action={markProgramme} values={{ id: p.id, version: String(p.version), mark: to }} label={`${word}: ${full}`} className={`ask-btn press ${to === "attended" ? "st-done" : "st-no"}`}>
      {word}
    </QuickForm>
  );
  return (
    <div className="list-row ask-row">
      <Link href={`/programmes/${p.id}`}>
        {p.kind === "private" ? t.prog.privateBusy : p.title}
        <small>{`${p.date === today ? "" : `${dmy(p.date).slice(0, 5)} `}${t.dayPart[dayPart(p.start)]}`}</small>
      </Link>
      {mark("attended", t.today.yes, t.today.attended)}
      {mark("missed", t.today.no, t.today.notAttended)}
    </div>
  );
}

const hm = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

/** The day: the card for now or next, the day's line, and one line for tomorrow. */
async function Day({ t, locale, list, tomorrow, today, now }: { t: Dictionary; locale: Locale; list: ProgrammeCard[]; tomorrow: ProgrammeCard[]; today: string; now: Date }) {
  const live = list.filter((p) => p.stored === "planned" && p.status === "next");
  const on = live.find((p) => p.date === today && p.start <= hm(now));
  const next = on ?? live[0];
  const clock = (hhmm: string) => clockWords(hhmm, locale, { am: t.prog.am, pm: t.prog.pm, parts: t.dayPart });
  let card = null;
  if (next) {
    const [full, day, trip] = await Promise.all([programmeFull(next.id, now), dayAnalysis(prisma, today), tripView(next.id, now)]);
    const leave = trip?.leaveBy ?? null;
    // When to leave (or when they left) and who drives, on the day itself.
    const travel = trip && next.date === today ? [trip.departedAt ? fmt(t.trip.leftAt, { time: clock(formatTime(trip.departedAt)) }) : leave ? fmt(t.trip.leaveAt, { time: clock(formatTime(leave)) }) : null, trip.driver?.name].filter(Boolean).join(" · ") : "";
    const startsAt = day.programmes.find((p) => p.id === next.id)?.start ?? now;
    const left = Math.max(1, Math.round((startsAt.getTime() - now.getTime()) / 60000));
    const directions = full && full.latitude !== null && full.longitude !== null ? `https://www.google.com/maps/dir/?api=1&destination=${full.latitude},${full.longitude}` : full?.place ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(full.place)}` : null;
    const priv = next.kind === "private";
    card = (
      <NowCard
        status="next"
        href={`/programmes/${next.id}`}
        kicker={on ? `${t.today.onNow} · ${fmt(t.today.endsAt, { time: clock(next.end) })}` : `${t.today.next} · ${fmt(t.today.left, { time: durationText(left, locale) })}`}
        title={priv ? t.prog.privateBusy : next.title}
        lines={
          <>
            <em>
              {clock(next.start)}
              {next.place && !priv ? ` · ${next.place}` : ""}
            </em>
            {travel && !on && !priv && !trip?.arrivedAt ? <em className="strong">{travel}</em> : null}
          </>
        }
        actions={
          !priv && (directions || full?.contactPhone) ? (
            <>
              {directions ? (
                <a href={directions} target="_blank" rel="noopener noreferrer">
                  {t.today.directions}
                </a>
              ) : null}
              {full?.contactPhone ? <a href={`tel:${telDigits(full.contactPhone)}`}>{t.today.call}</a> : null}
            </>
          ) : undefined
        }
      />
    );
  }
  const first = tomorrow.find((p) => p.stored === "planned") ?? tomorrow[0];
  return (
    <>
      {card}
      <SectionTitle className="mt-[18px]">{t.today.todays}</SectionTitle>
      {list.length === 0 ? (
        <Empty>{t.today.noneToday}</Empty>
      ) : (
        <Timeline>
          {list.map((p) => (
            <TimelineItem
              key={p.id}
              href={`/programmes/${p.id}`}
              status={p.status}
              time={clock12(p.start)}
              part={t.dayPart[dayPart(p.start)]}
              title={p.kind === "private" ? t.prog.privateBusy : p.title}
              place={p.kind === "private" ? "" : (p.place ?? "")}
              statusText={cardStatusText(t, p)}
            />
          ))}
        </Timeline>
      )}
      <ListBox className="mt-[14px]">
        <ListRow href={`/calendar/${addDaysKey(today, 1)}`} title={t.today.tomorrow} note={first ? fmt(t.today.tomorrowCount, { n: tomorrow.length, time: clock(first.start) }) : t.today.tomorrowNone} />
      </ListBox>
    </>
  );
}
