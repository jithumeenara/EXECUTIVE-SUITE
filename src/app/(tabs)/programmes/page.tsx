import { io } from "next/cache";
import Link from "next/link";
import { signedIn } from "@/components/page-boundary";
import { AddButton } from "@/components/ui/add-button";
import { FilterChips } from "@/components/ui/chips";
import { Arrow, Icon } from "@/components/ui/icons";
import { PageBody, PageHeader } from "@/components/ui/page";
import { DateHead, Timeline, TimelineItem } from "@/components/ui/timeline";
import { getDictionary } from "@/i18n/server";
import { clock12, clockWords, halfDay, dmy, fmt } from "@/i18n/format";
import { weekday } from "@/lib/calendar";
import { cardHref, cardStatusText, cardTitle, placeLine } from "@/lib/card-words";
import type { CurrentUser } from "@/lib/authz";
import { eyesOf } from "@/server/private";
import { todayKey } from "@/lib/time";
import { getMember } from "@/server/member";
import { countOpenInvitations, countToMark, LIST_FILTERS, listCards, openInvitations, type ListFilter } from "@/server/programmes";
import { DeclineSheet, InviteAccept } from "@/app/(full)/programmes/programme-parts";

// പരിപാടികൾ (app-03, app-04, app-11): search, status chips, cards grouped by date. Invitations
// come as cards to accept or decline.
export default signedIn(async function ProgrammesPage({ searchParams, user }: PageProps<"/programmes"> & { user: CurrentUser }) {
  await io();
  const sp = await searchParams;
  const t = await getDictionary();
  const w = t.programmes;
  const now = new Date();
  const today = todayKey();
  const f: ListFilter = LIST_FILTERS.includes(sp.f as ListFilter) ? (sp.f as ListFilter) : "upcoming";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const eyes = await eyesOf(user.id);
  const [invCount, askCount] = await Promise.all([countOpenInvitations(eyes), countToMark(now, eyes)]);
  const link = (k: string) => `/programmes?f=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const chips = [
    { key: "upcoming", label: w.upcoming, dot: "next" as const },
    { key: "invitations", label: w.invitations, dot: "next" as const, count: invCount },
    { key: "ask", label: t.status.ask, dot: "ask" as const, count: askCount },
    { key: "done", label: t.statusShort.done, dot: "done" as const },
    { key: "put", label: t.statusShort.put, dot: "put" as const },
    { key: "no", label: t.statusShort.no, dot: "no" as const },
    { key: "all", label: w.all },
  ].map((c) => ({ ...c, href: link(c.key) }));

  const header = (
    <PageHeader title={w.title}>
      <form action="/programmes" role="search" className="search-form">
        <input type="hidden" name="f" value={f} />
        <input className="search" type="search" name="q" defaultValue={q} aria-label={w.searchLabel} placeholder={w.search} enterKeyHint="search" />
      </form>
      <FilterChips label={w.filters} chips={chips} current={f} />
    </PageHeader>
  );

  const clock = (hhmm: string) => clockWords(hhmm);
  if (f === "invitations" && !q) {
    const [list, member] = await Promise.all([openInvitations(now, eyes), getMember()]);
    return (
      <>
        {header}
        <PageBody>
          <Link href="/programmes/link" className="list-box list-row link-row">
            <Icon name="add" />
            <span>
              {t.organiser.pageTitle}
              <small>{t.organiser.rowNote}</small>
            </span>
            <Arrow />
          </Link>
          {list.length === 0 ? <div className="empty">{t.prog.noInvitations}</div> : null}
          <div className="inv-list">
            {list.map((p) => (
              <article key={p.id} className="tint-card st-next inv-card">
                <a href={`/programmes/${p.id}`} className="inv-link">
                  <small>{fmt(t.prog.inviteFrom, { who: p.invitedBy ?? t.prog.notGiven })}</small>
                  <b>{p.title}</b>
                  <span>
                    {dmy(p.date).slice(0, 5)} {clock(p.start)}
                    {p.place ? ` · ${p.place}` : ""}
                    {p.reach && p.status === "next" ? ` · ${fmt(t.prog.reachAt, { time: clock(p.reach) })}` : ""}
                  </span>
                </a>
                {p.clashes.map((c, i) => (
                  <p key={i} className="prog-invite-clash">
                    {fmt(t.prog.inviteClash, { title: c ?? t.prog.privateBusy })}
                  </p>
                ))}
                <div className="prog-invite-actions">
                  <InviteAccept id={p.id} version={p.version} />
                  <DeclineSheet
                    id={p.id}
                    version={p.version}
                    text={fmt(t.prog.declineText, { who: p.invitedBy ?? "", member: member?.name ?? t.prog.theMember, title: p.title, date: dmy(p.date) })}
                    wa={null}
                  />
                </div>
              </article>
            ))}
          </div>
        </PageBody>
        <AddButton href="/programmes/new?invitation=1&back=/programmes" label={t.prog.addInvitation} />
      </>
    );
  }

  const rows = await listCards(f, q, now, eyes);
  const days = [...new Set(rows.map((r) => r.date))];
  return (
    <>
      {header}
      <PageBody>
        {rows.length === 0 ? <div className="empty">{q ? t.common.nothingFound : t.common.none}</div> : null}
        {days.map((d) => (
          <section key={d}>
            <DateHead date={dmy(d)} rest={d === today ? `${t.days[weekday(d)]} · ${w.todayMark}` : t.days[weekday(d)]} today={d === today} />
            <Timeline flat>
              {rows
                .filter((r) => r.date === d)
                .map((r) => (
                  <TimelineItem
                    key={r.id}
                    flat
                    href={cardHref(r)}
                    status={r.invitation === "open" ? "next" : r.invitation === "declined" ? "no" : r.status}
                    time={clock12(r.start)}
                    part={halfDay(r.start)}
                    title={cardTitle(t, r)}
                    place={placeLine(t, r, clock)}
                    statusText={r.invitation === "open" ? t.prog.invitation : r.invitation === "declined" ? t.prog.declined : cardStatusText(t, r)}
                  />
                ))}
            </Timeline>
          </section>
        ))}
      </PageBody>
      <AddButton href="/programmes/new?back=/programmes" label={t.common.addProgramme} />
    </>
  );
});
