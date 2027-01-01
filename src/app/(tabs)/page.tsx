import { io } from "next/cache";
import Link from "next/link";
import { Fragment } from "react";
import { LegLine, LegRow, inOrder } from "@/components/leg-row";
import { WayLine } from "@/components/ui/way-line";
import { DayMark } from "@/components/ui/day-mark";
import { RefreshAt } from "@/components/refresh-at";
import { WithNow } from "@/components/with-now";
import { thereAt } from "@/lib/trip-break";
import { breakName, breakOn, leftWords } from "@/lib/way-words";
import { dayLineNow } from "@/server/delays";
import { onWayTo } from "@/server/on-way-here";
import { withThemNow } from "@/server/with-now";
import { isMine } from "@/server/with-them";
import { redirect } from "next/navigation";
import { QuickForm } from "@/components/form";
import { signedIn } from "@/components/page-boundary";
import { AddButton } from "@/components/ui/add-button";
import { CallLink } from "@/components/ui/contact";
import { kindIcon } from "@/components/ui/icon-map";
import { Arrow, Icon, IconTile, PersonIcon } from "@/components/ui/icons";
import { StatusIcon } from "@/components/ui/status";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { Empty, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { Tabs } from "@/components/ui/tabs";
import { Timeline, TimelineItem } from "@/components/ui/timeline";
import { NowCard } from "@/components/ui/tint-card";
import { Dashboard } from "@/components/dashboard";
import { OtherDevices } from "@/components/other-devices";
import { SafetyCard } from "@/components/safety-card";
import { otherDevices } from "@/server/devices";
import { AlertAnswers } from "@/components/alert-answers";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { clock12, clockWords, halfDay, dmy, fmt, minutesText } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { getDictionary, getLocale } from "@/i18n/server";
import type { CurrentUser } from "@/lib/authz";
import { weekday } from "@/lib/calendar";
import { clashWords } from "@/lib/clash-words";
import { timeOn } from "@/lib/when-words";
import { cardHref, cardStatusText, cardTitle, holds, placeLine } from "@/lib/card-words";
import type { Eyes } from "@/lib/private";
import { eyesOf } from "@/server/private";
import { calledAs } from "@/lib/alert-text";
import { prisma } from "@/lib/db";
import { homeHref, homeTab } from "@/lib/home-view";
import { isSolemn, legToTell, mascotView, type MascotFacts, type MascotView } from "@/lib/mascot";
import { durationText } from "@/lib/issue-text";
import { placeHref } from "@/lib/maps-link";
import { addDaysKey, formatTime, istHour, todayKey } from "@/lib/time";
import { markProgramme } from "@/app/(full)/programmes/actions";
import { alertCards } from "@/server/alert-cards";
import { dashboardFigures } from "@/server/dashboard";
import { homeViewOf } from "@/server/home-view";
import { AlongTool, CarTool } from "@/components/car-tools";
import { carChanges } from "@/lib/car-words";
import { carSheet } from "@/server/car-choices";
import { crewOfDay } from "@/server/day-crew";
import { alongSheet } from "@/server/trips";
import { placesNow } from "@/server/live-places";
import { legsOfDay, rideNow, type DayLeg } from "@/server/journeys";
import { mascotOf, mascotWho } from "@/server/mascot";
import { withFullVoice } from "@/server/voice-lines";
import { getMember } from "@/server/member";
import { dayAnalysis } from "@/server/programme-plan";
import { cardsOfDay, countOpenInvitations, dueTodos, listCards, programmeFull, type ProgrammeCard } from "@/server/programmes";
import { tripView } from "@/server/trips";

// The home page with three tabs: the dashboard (owner, 25 Dec 2026), the day itself (ഇന്ന്), and what
// waits for an answer; each login chooses in Settings which one opens first. On a wide screen the day
// and the answers stand side by side. A new installation starts with the first setup.
export default signedIn(async function TodayPage({ searchParams, user }: PageProps<"/"> & { user: CurrentUser }) {
  const member = await getMember();
  if (!member) redirect("/setup");
  await io();
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const view = await homeViewOf(user.id);
  const tab = homeTab((await searchParams).tab, view);
  const today = todayKey();
  const now = new Date();
  const me = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true, alertLabel: true, asksFirst: true } });
  // The first sign-in with a password that was given to them.
  if (me.asksFirst) redirect("/welcome");
  const [others, eyes] = await Promise.all([otherDevices(user.id), eyesOf(user.id)]);
  const reader = { honorific: me.alertLabel === "executive" ? member.honorific : null, name: me.name, locale, outside: false };
  const [list, tomorrow, asks, invites, due, alerts, ride] = await Promise.all([
    cardsOfDay(today, now, eyes),
    cardsOfDay(addDaysKey(today, 1), now, eyes),
    listCards("ask", "", now, eyes),
    countOpenInvitations(eyes),
    dueTodos(today, eyes),
    alertCards(now, reader, t.today.seen, user),
    rideNow(now),
  ]);
  const figures = tab === "dashboard" ? await dashboardFigures({ from: member.from, to: member.to }, today, now) : null;
  // The flight or train that comes first, on the dashboard too.
  const legs = figures ? (await legsOfDay(today, now)).filter((l) => l.state !== "off" && l.state !== "landed" && !l.forNothing) : [];
  const ahead = legs[0];
  const state = figures ? await nextNow({ list, today, now, eyes }) : null;
  let mascot: MascotView | null = null;
  if (figures && (await mascotOf(user.id)).on) {
    // In the evening the flight of the early morning counts too.
    const early = legs.length || istHour(now) < 18 ? [] : (await legsOfDay(addDaysKey(today, 1), now)).filter((l) => l.state === "ahead" && !l.forNothing && l.departsAt.getTime() - now.getTime() < EARLY_MS);
    const leg = legToTell(legs.length ? legs : early);
    const who = await mascotWho({ user: { id: user.id, name: me.name, isMember: me.alertLabel === "executive" }, member, locale, next: state && !state.next.hidden ? state.next : null, legId: leg?.id ?? null, now });
    mascot = await withFullVoice(mascotView(mascotFacts({ s: state, list, tomorrow, leg, goesTo: who.goesTo, today, now, t }), who, t), locale, now, user.role !== "superadmin");
  }
  const waiting = asks.length + invites + due.length + alerts.filter((a) => !a.info && !a.asksAt).length;
  const info = alerts.filter((a) => a.info);
  const withThem = figures ? await withThemNow(now) : null;
  const tabs = {
    dashboard: { key: "dashboard", label: t.dash.tab, href: homeHref("dashboard", view) },
    day: { key: "day", label: t.today.title, href: homeHref("day", view) },
    answers: { key: "answers", label: t.today.replies, href: homeHref("answers", view), count: waiting, narrow: true },
  };
  const photo = (
    <Link href="/profile" className="avatar-btn press" aria-label={t.common.profile}>
      <span className="avatar" style={{ width: 36, height: 36 }}>
        <PersonIcon />
      </span>
    </Link>
  );
  return (
    <>
      <PageHeader title={figures ? t.dash.tab : t.today.title} small={`${dmy(today)} · ${t.days[weekday(today)]}`} leading={photo}>
        <div className="head-row split-tabs">
          <Tabs
            label={t.dash.home}
            current={tab}
            tabs={view === "today" ? [tabs.day, tabs.answers, tabs.dashboard] : [tabs.dashboard, tabs.day, tabs.answers]}
          />
        </div>
      </PageHeader>
      <PageBody>
        {others.length ? <OtherDevices list={others} /> : null}
        {figures ? (
          <Dashboard safety={<SafetyCard t={t} userId={user.id} />} withNow={withThem ? <WithNow t={t} who={withThem} /> : null} t={t} name={calledAs(reader)} now={now} list={list} next={nextCard({ s: state, t, locale, today, now })} mascot={mascot} leg={ahead ? <ListBox small className="dash-leg"><LegLine t={t} leg={ahead} /></ListBox> : null} urgent={alerts.filter((a) => a.urgent)} waiting={waiting} figures={figures} dayHref={tabs.day.href} answersHref={tabs.answers.href} />
        ) : (
        <div className="split">
          <section data-tab-off={tab !== "day" || undefined}>
            {ride ? (
              <div className="ride-now">
                <Link href={`/tickets/${ride.id}`}>
                  <Icon name="car" />
                  <span>
                    <b>{fmt(t.today.ridePicks, { name: ride.name })}</b>
                    {ride.wait || ride.vehicle ? <small>{[ride.vehicle, ride.wait].filter(Boolean).join(" · ")}</small> : null}
                  </span>
                </Link>
                {ride.phone ? <CallLink phone={ride.phone}>{t.today.rideCall}</CallLink> : null}
              </div>
            ) : null}
            {tab === "day" && alerts.some((a) => a.urgent) ? <div className="day-urgent"><AlertAnswers items={alerts.filter((a) => a.urgent)} /></div> : null}
            <Day eyes={eyes} userId={user.id} t={t} locale={locale} list={list} tomorrow={tomorrow} today={today} now={now} />
          </section>
          <aside data-tab-off={tab !== "answers" || undefined} aria-label={t.today.replies}>
            <SectionTitle className="split-aside-title">
              {t.today.replies} {waiting ? <span className="tab-count">{waiting}</span> : null}
            </SectionTitle>
            <AlertAnswers items={alerts.filter((a) => !a.info)} />
            {waiting === 0 && alerts.length === info.length ? <Empty icon="check">{t.today.nothingWaits}</Empty> : null}
            {invites || due.length ? (
              <ListBox small className="alert-rows">
                {invites ? <ListRow href="/programmes?f=invitations" icon="invitation" tone="blue" title={invites === 1 ? t.today.oneToDecide : fmt(t.today.invitesToDecide, { n: invites })} /> : null}
                {due.map((x) => (
                  <ListRow key={x.id} href={x.programme ? `/programmes/${x.programme.id}` : "/todo"} icon="todo" tone="yellow" title={x.text} note={fmt(t.today.promiseNote, { date: dmy(x.dueOn!).slice(0, 5) })} />
                ))}
              </ListBox>
            ) : null}
            {asks.length ? (
              <>
                <SectionTitle icon="check">{t.today.attendedQ}</SectionTitle>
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
            {info.length ? (
              <>
                <SectionTitle icon="bell">{t.today.goodToKnow}</SectionTitle>
                <AlertAnswers items={info} />
              </>
            ) : null}
          </aside>
        </div>
        )}
      </PageBody>
      <AddButton href="/programmes/new?back=/" label={t.common.addProgramme} />
    </>
  );
});

/** A flight or train so soon after an evening is told that evening. */
const EARLY_MS = 10 * 3_600_000;
/** So many are shown at once; the rest open with one tap. */
const ASKS_SHOWN = 5;

/** "Attended?" as one plain row: many of them stay calm, and one tap answers. */
function AskRow({ t, p, today }: { t: Dictionary; p: ProgrammeCard; today: string }) {
  const mark = (to: "attended" | "missed", word: string, full: string) => (
    <QuickForm action={markProgramme} values={{ id: p.id, version: String(p.version), mark: to }} label={`${word}: ${full}`} className={`ask-btn press ${to === "attended" ? "st-done" : "st-no"}`}>
      <StatusIcon status={to === "attended" ? "done" : "no"} />
      {word}
    </QuickForm>
  );
  return (
    <div className="list-row ask-row">
      <Link href={`/programmes/${p.id}`}>
        {p.title}
        <small>{`${p.date === today ? "" : `${dmy(p.date).slice(0, 5)} `}${clockWords(p.start)}`}</small>
      </Link>
      {mark("attended", t.today.yes, t.today.attended)}
      {mark("missed", t.today.no, t.today.notAttended)}
    </div>
  );
}

const hm = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

/** The programme on now or next today, and how far they are with it: one reading for the card and the mascot. */
async function nextNow({ list, today, now, eyes }: { eyes: Eyes; list: ProgrammeCard[]; today: string; now: Date }) {
  // In the order of being there: the asked time counts before the official start.
  const due = (p: ProgrammeCard) => `${p.date} ${p.reach ?? p.start}`;
  const live = list.filter((p) => p.stored === "planned" && (p.status === "next" || p.status === "now")).sort((a, b) => due(a).localeCompare(due(b)));
  const begun = live.find((p) => p.date === today && (p.reach ?? p.start) <= hm(now));
  const next = begun ?? live[0];
  if (!next) return null;
  const [full, day, trip] = await Promise.all([programmeFull(next.id, now, eyes), dayAnalysis(prisma, today), tripView(next.id, now)]);
  const leave = trip?.leaveBy ?? null;
  // Left and not there: on the way until the road and the breaks are over, also past the time to be there.
  const left0 = next.date === today && !next.hidden && !trip?.arrivedAt ? next.left : null;
  const pause = left0 && trip?.pause?.until && trip.pause.until > now ? trip.pause : null;
  const there = left0 && trip?.minutes ? thereAt(left0, trip.minutes, trip.pause?.taken) : null;
  const going = !!left0 && (!!pause || !begun || (there !== null && now < there));
  const on = going ? undefined : begun;
  const late = there && there > next.due ? Math.floor((there.getTime() - next.due.getTime()) / 60_000) : 0;
  const far = going && trip ? await onWayTo(next.id, trip, now) : null;
  return { next, full, day, trip, leave, pause, there, going, on, late, far };
}
type NextNow = Awaited<ReturnType<typeof nextNow>>;

/** What the mascot goes by: only what this login sees on the page anyway. */
function mascotFacts({ s, list, tomorrow, leg, goesTo, today, now, t }: { s: NextNow; list: ProgrammeCard[]; tomorrow: ProgrammeCard[]; leg?: DayLeg; goesTo: string | null; today: string; now: Date; t: Dictionary }): MascotFacts {
  const first = tomorrow.find((p) => p.stored === "planned");
  const open = s && !s.next.hidden ? s : null;
  return {
    now,
    total: list.filter((p) => p.status !== "no" && p.status !== "put").length,
    after: list.filter((p) => p.status === "next" && p.id !== s?.next.id).length,
    next: s ? { title: cardTitle(t, s.next), kind: s.next.kind, hidden: s.next.hidden, due: s.next.hidden ? new Date(s.next.span[0]) : s.next.due, end: new Date(s.next.span[1]) } : null,
    on: !!s?.on,
    arrived: !!open?.trip?.arrivedAt,
    going: !!open?.going,
    pause: open?.pause ? { until: open.pause.until!, name: breakName(t, open.pause) } : null,
    // As on the card: a time that is over is not said.
    there: open?.there && open.there > now ? open.there : null,
    late: open?.late ?? 0,
    km: open?.far?.left ? open.far.left.km : null,
    // Once the flight or train to it has left, the time to leave for that is over, marked or not.
    leave: open && open.next.date === today && !open.trip?.departedAt && !open.trip?.arrivedAt && !open.trip?.legs.some((l) => l.departsAt <= now) ? open.leave : null,
    leg: leg ? { mode: leg.mode, from: leg.from, to: leg.to, state: leg.state, departsAt: leg.departsAt, arrivesAt: leg.arrivesAt, title: goesTo, leaveBy: leg.before?.leaveBy ?? null, // The car from home fetches them: arranged, as the row of the day says it.
      ride: leg.after?.home ? "ready" : (leg.after?.ride ?? null), driver: leg.after?.home ?? leg.after?.driver ?? null } : null,
    grief: list.some((p) => !p.hidden && p.status !== "no" && p.status !== "put" && isSolemn(p.title)),
    tomorrow: first ? { start: first.hidden ? first.start : (first.reach ?? first.start), hidden: first.hidden, kind: first.kind, title: cardTitle(t, first) } : null,
  };
}

/** The card for the programme on now, or the next one today; null when nothing is left. */
function nextCard({ s, t, locale, today, now }: { s: NextNow; t: Dictionary; locale: Locale; today: string; now: Date }) {
  if (!s) return null;
  const { next, full, day, trip, leave, pause, there, going, on, late, far } = s;
  const clock = (hhmm: string) => clockWords(hhmm);
  const farWords = far ? leftWords(t, far) : null;
  // When to leave (or when they left) and who drives, on the day itself.
  const travel = trip && next.date === today ? [trip.departedAt ? fmt(t.trip.leftAt, { time: clock(formatTime(trip.departedAt)) }) : leave ? fmt(t.trip.leaveAt, { time: timeOn(leave, today) }) : trip.far ? t.trip.far : null, !trip.departedAt && trip.km ? fmt(t.trip.kmOnly, { km: trip.km }) : null, trip.car.driver].filter(Boolean).join(" · ") : "";
  const startsAt = day.programmes.find((p) => p.id === next.id)?.start ?? now;
  const left = Math.max(1, Math.round((startsAt.getTime() - now.getTime()) / 60000));
  const directions = full ? placeHref(full) : null;
  const priv = next.hidden;
  return (
    <NowCard
      status={on ? "now" : "next"}
      icon={kindIcon(next.kind)}
      live={!!on}
      href={cardHref(next)}
      kicker={on ? t.today.onNow : going ? t.pause.onWay : `${t.today.next} · ${fmt(t.today.left, { time: durationText(left, locale) })}`}
      title={cardTitle(t, next)}
      lines={
        <>
          <em>
            <Icon name="clock" />
            {next.until && !priv ? `${clock(next.start)} – ${clock(next.until)}` : clock(next.start)}
          </em>
          {next.place && !priv ? (
            <em>
              <Icon name="map" />
              {next.place}
            </em>
          ) : null}
          {next.reach && !on && !priv && next.due > now ? (
            <em className="strong">
              <Icon name="bell" />
              {fmt(t.prog.reachAt, { time: clock(next.reach) })}
            </em>
          ) : null}
          {travel && !on && !priv && !trip?.arrivedAt ? (
            <em className="strong is-car">
              <Icon name="car" />
              {travel}
            </em>
          ) : null}
          {pause ? (
            <em className="strong is-break">
              <Icon name="cup" />
              {breakOn(t, pause, today)}
              <RefreshAt at={pause.until!.getTime()} />
            </em>
          ) : null}
          {going && there && there > now ? (
            <em>
              <Icon name="clock" />
              {fmt(t.pause.there, { time: clock(formatTime(there)) })}
              {late ? ` · ${fmt(t.pause.lateBy, { time: minutesText(late, t.trip) })}` : ""}
            </em>
          ) : null}
          {farWords ? (
            <em>
              <Icon name="here" />
              {farWords}
            </em>
          ) : null}
        </>
      }
      actions={
        !priv && (directions || full?.contactPhone) ? (
          <>
            {directions ? (
              <a href={directions} target="_blank" rel="noopener noreferrer">
                <Icon name="directions" />
                {t.today.directions}
              </a>
            ) : null}
            {full?.contactPhone ? (
              <CallLink phone={full.contactPhone} className="">
                {t.today.call}
              </CallLink>
            ) : null}
          </>
        ) : undefined
      }
    />
  );
}

/** The day: the card for now or next, the day's line, and one line for tomorrow. */
async function Day({ eyes, userId, t, locale, list, tomorrow, today, now }: { eyes: Eyes; userId: string; t: Dictionary; locale: Locale; list: ProgrammeCard[]; tomorrow: ProgrammeCard[]; today: string; now: Date }) {
  const clock = (hhmm: string) => clockWords(hhmm);
  const [state, { ways, clashes, notes, mine, onWay }, crew, legs, places] = await Promise.all([nextNow({ list, today, now, eyes }), dayLineNow(today, now, t, userId), crewOfDay(today, now), legsOfDay(today, now), placesNow(now)]);
  const along = crew ? [crew.people.join(", "), crew.drivers.length ? fmt(t.today.alongDriver, { names: crew.drivers.join(", ") }) : "", crew.vehicles.join(", ")].filter(Boolean).join(" · ") : "";
  const changes = carChanges(t, crew?.cars ?? []);
  const [car, people] = crew && !crew.over ? await Promise.all([carSheet({ day: today }, now), alongSheet(crew.programmeId, today)]) : [null, null];
  const tools = car && people ? <><CarTool data={car} /><AlongTool data={people} /></> : null;
  const first = tomorrow.find((p) => p.stored === "planned") ?? tomorrow[0];
  return (
    <>
      {nextCard({ s: state, t, locale, today, now })}
      {crew && (along || !crew.over) ? (
        <div className="stay-row is-crew">
          <IconTile name="people" tone="blue" />
          <span>
            <small>{t.today.along}</small>
            <b>{along || t.today.alongNone}</b>
          </span>
          {tools}
        </div>
      ) : null}
      {places.length ? (
        <ListBox spaced>
          {places.map((x) => (
            // Not a <Link>: the place is looked up at the tap, never beforehand.
            <a key={x.id} href={`/api/live-place/${x.id}`} target="_blank" rel="noopener noreferrer" className="list-row press">
              <IconTile name="here" tone="green" />
              <span>
                {fmt(t.today.liveTitle, { name: x.name })}
                <small>{fmt(t.today.liveNote, { time: formatTime(x.seenAt) })}</small>
              </span>
              <Arrow />
            </a>
          ))}
        </ListBox>
      ) : null}
      <SectionTitle className="mt-[22px]" icon="programmes">{t.today.todays}</SectionTitle>
      {list.length === 0 && legs.length === 0 ? (
        <Empty icon="sun">{t.today.noneToday}</Empty>
      ) : (
        <Timeline icons live>
          {inOrder(list, legs, today).map((x) => {
            if ("leg" in x) return <LegRow key={x.leg.id} t={t} leg={x.leg} day={today} />;
            const p = x.card;
            return (
            <Fragment key={p.id}>
            {p.stored === "planned" && (p.status === "next" || p.status === "now") ? <WayLine t={t} way={ways.get(p.id)} to={p.id} day={today} card={p} car={changes.get(p.id)} tool mine={isMine(mine, p.id)} onWay={onWay?.to === p.id ? onWay : null} clash={clashWords(t, locale, clashes.get(p.id), list)} /> : null}
            <TimelineItem
              href={cardHref(p)}
              status={p.status}
              icon={kindIcon(p.kind)}
              span={holds(p) ? p.span : undefined}
              time={clock12(p.start)}
              part={halfDay(p.start)}
              title={cardTitle(t, p)}
              place={placeLine(t, p, clock)}
              statusText={cardStatusText(t, p)}
              mark={!p.hidden && notes.has(p.id) ? <DayMark note={notes.get(p.id)!} title={cardTitle(t, p)} /> : null}
            />
            </Fragment>
            );
          })}
        </Timeline>
      )}
      <ListBox spaced className="mt-[16px]">
        <ListRow href={`/calendar/${addDaysKey(today, 1)}`} icon="tomorrow" tone="violet" title={t.today.tomorrow} note={first ? fmt(t.today.tomorrowCount, { n: tomorrow.length, time: clock(first.start) }) : t.today.tomorrowNone} />
      </ListBox>
    </>
  );
}
