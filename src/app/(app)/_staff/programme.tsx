// One programme for a staff login: time, place, what they may mark and (when allowed) who to call.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Navigation } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, Detail, PageHeader, buttonClass } from "@/components/ui";
import { ContactList } from "@/components/contact-list";
import { QuickActionForm } from "@/components/form";
import { EXECUTIVE_TRANSITIONS, PROGRAMME_STATUS, PROGRAMME_TRANSITIONS, mapsUrl } from "@/lib/labels";
import { beforeItsDay, tooEarly } from "@/lib/programme-timing";
import { formatTime, istDateKey } from "@/lib/time";
import { contactsFor } from "@/server/programme-contacts";
import { staffProgramme, staffTrips, type StaffUser } from "@/server/staff-view";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { longDay, shortDay } from "@/i18n/dates";
import { changeProgrammeStatus, extendProgramme } from "../programmes/actions";

const MARK = { EN_ROUTE: "markEnRoute", ONGOING: "markStarted", COMPLETED: "markFinished" } as const;
type Mark = keyof typeof MARK;

export async function StaffProgrammePage({ user, id }: { user: StaffUser; id: string }) {
  const [p, t, locale] = await Promise.all([staffProgramme(user, id), getDictionary(), getLocale()]);
  if (!p) notFound();
  const d = t.staffDay;
  const { staff } = user;
  const day = istDateKey(p.officialStart);
  const [contacts, dayTrips] = await Promise.all([staff.seeContacts ? contactsFor([p.id]).then((m) => m.get(p.id) ?? []) : [], staffTrips(user, day, day)]);
  const trips = dayTrips.filter((x) => x.toProgramme?.id === p.id && x.status !== "CANCELLED");
  const off = p.status === "CANCELLED" || p.status === "POSTPONED";
  const notYet = beforeItsDay(p.officialStart);
  const marks = (Object.keys(MARK) as Mark[]).filter((to) => staff.markProgrammes && !off && EXECUTIVE_TRANSITIONS.includes(to) && PROGRAMME_TRANSITIONS[p.status].includes(to) && !tooEarly(to, p.officialStart));
  const canExtend = staff.markProgrammes && !notYet && !off && p.status !== "COMPLETED";
  const map = p.venue ? mapsUrl(p.venue) : null;
  const extended = p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : null;
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        title={p.title}
        description={`${longDay(p.officialStart, locale)} · ${formatTime(p.officialStart)}–${formatTime(p.officialEnd)}`}
        back={staff.range === "TODAY" ? { href: "/", label: t.nav.home } : { href: "/calendar", label: t.nav.calendar }}
      />
      <div className="space-y-5">
        <Card>
          <CardBody className="pt-2 sm:pt-3">
            <dl>
              {(p.status !== "PLANNED" || extended) && (
                <Detail label={d.state}>
                  <span className="flex flex-wrap items-center gap-2">
                    {p.status !== "PLANNED" && <Badge tone={PROGRAMME_STATUS[p.status].tone}>{t.status[p.status]}</Badge>}
                    {extended && <span className="text-sm font-semibold text-brand-700">{fmt(d.nowEnds, { time: formatTime(extended) })}</span>}
                  </span>
                </Detail>
              )}
              <Detail label={d.venue}>
                {p.venue ? (
                  <>
                    {p.venue.name}
                    {p.venue.address && <span className="block text-sm font-normal text-muted">{p.venue.address}</span>}
                  </>
                ) : (
                  t.timeline.noVenue
                )}
              </Detail>
              <Detail label={d.executive}>{p.executive.name}</Detail>
            </dl>
            {map && (
              <a href={map} target="_blank" rel="noreferrer" className={buttonClass("secondary", "md", "mt-3 h-12 w-full")}>
                <Navigation className="size-4" aria-hidden="true" />
                {d.directions}
              </a>
            )}
          </CardBody>
        </Card>

        {staff.markProgrammes && (marks.length > 0 || canExtend || (notYet && !off)) && (
          <Card>
            <CardHeader title={d.markTitle} />
            <CardBody className="space-y-4">
              {notYet && <p className="text-sm text-muted">{fmt(d.tooEarly, { date: shortDay(p.officialStart, locale) })}</p>}
              {marks.length > 0 && (
                <div className="grid auto-cols-fr grid-flow-col gap-2">
                  {marks.map((to) => (
                    <QuickActionForm key={to} action={changeProgrammeStatus}>
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="to" value={to} />
                      <input type="hidden" name="note" value="" />
                      <button type="submit" className={buttonClass(to === "EN_ROUTE" ? "secondary" : "primary", "md", "h-12 w-full px-2")}>
                        {d[MARK[to]]}
                      </button>
                    </QuickActionForm>
                  ))}
                </div>
              )}
              {canExtend && (
                <div>
                  <p className="mb-2 text-sm font-medium text-muted">{d.over}</p>
                  <div className="grid grid-cols-3 gap-2">
                    {[15, 30, 60].map((m) => (
                      <QuickActionForm key={m} action={extendProgramme}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="minutes" value={m} />
                        <input type="hidden" name="end" value={(extended ?? p.officialEnd).toISOString()} />
                        <button type="submit" className={buttonClass("secondary", "md", "w-full px-2")}>
                          {fmt(t.queue.plus, { m })}
                        </button>
                      </QuickActionForm>
                    ))}
                  </div>
                </div>
              )}
            </CardBody>
          </Card>
        )}

        {contacts.length > 0 && (
          <Card>
            <CardHeader title={t.today.contacts} />
            <CardBody>
              <ContactList contacts={contacts} />
            </CardBody>
          </Card>
        )}

        {trips.length > 0 && (
          <Card>
            <CardHeader title={d.trips} />
            <CardBody className="pt-1">
              <ul className="divide-y divide-line">
                {trips.map((x) => (
                  <li key={x.id}>
                    <Link href={`/travel/${x.id}`} className="block py-2.5 hover:underline">
                      <span className="block break-words font-semibold">
                        {x.origin} → {x.destination}
                      </span>
                      <span className="block text-sm text-muted">{fmt(d.leaves, { time: formatTime(x.plannedDeparture) })}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}
