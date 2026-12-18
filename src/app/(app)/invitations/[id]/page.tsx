import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import { ChangeList } from "@/components/change-list";
import Link from "next/link";
import { ProgrammeLink } from "@/components/programme-link";
import { notFound } from "next/navigation";
import { CalendarDays, CalendarPlus, History, Mail, Pencil } from "lucide-react";
import { CallIcon } from "@/components/call-buttons";
import { Alert, Badge, ButtonLink, Card, CardBody, CardHeader, Detail, PageHeader, buttonClass } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { IssueBar } from "@/components/day-timeline";
import { canManage, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { INVITATION_STATUS, INVITATION_TRANSITIONS, REPLY_URGENCY, inviter, replyUrgency } from "@/lib/invitations";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { addMinutes, formatTime, toInputDate, todayKey } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { longDay, shortDate } from "@/i18n/dates";
import { changeLog } from "@/server/change-log";
import { checkProgrammeSlot } from "@/server/day-plan";
import { deleteInvitation, markInvitationReplied } from "../actions";
import { InvitationDecisionForm } from "../invitation-forms";
import { pageViewer, seesProgramme } from "@/server/programme-privacy";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).invitations.editPage.back };
}

export default async function InvitationPage({ params }: PageProps<"/invitations/[id]">) {
  const [user, dict, locale] = await Promise.all([requireUser(), getDictionary(), getLocale()]);
  const t = dict.invitations.detail;
  const dt = (d: Date) => `${shortDate(d, locale)}, ${formatTime(d)}`;
  const manage = canManage(user);
  const { id } = await params;
  const inv = await prisma.eventInvitation
    .findUnique({
      where: { id },
      include: {
        venue: { select: { id: true, name: true, address: true } },
        executive: { select: { id: true, name: true, defaultBufferMinutes: true } },
        programme: { select: { id: true, title: true, status: true, officialStart: true } },
      },
    })
    .catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!inv || (visible && !visible.includes(inv.executiveId))) notFound();
  // On the schedule as a private programme this person was not given: the invitation is theirs no more.
  if (inv.programme && !(await seesProgramme(user, inv.programme.id))) notFound();

  const st = INVITATION_STATUS[inv.status];
  const urgency = replyUrgency({ status: inv.status, replyBy: inv.replyBy ? toInputDate(inv.replyBy) : null, replied: Boolean(inv.repliedAt) }, todayKey());
  // A private programme made from it is named only to those who see it whole.
  const programme = inv.programme && (await seesProgramme(user, inv.programme.id)) ? inv.programme : null;
  // The executive's day at the invited time, with the same clash check as a new programme.
  const assumedEnd = inv.eventStart ? (inv.eventEnd ?? addMinutes(inv.eventStart, 60)) : null;
  const day =
    inv.eventStart && assumedEnd && !inv.programme
      ? await checkProgrammeSlot(inv.executive, { title: inv.eventTitle, start: inv.eventStart, end: assumedEnd, venueId: inv.venueId }, await pageViewer(user))
      : null;
  // "No venue" is not a clash: say it once, only when there is other travel to check.
  const issues = day ? day.issues.filter((i) => i.kind !== "MISSING_VENUE") : [];
  const travelUnchecked = Boolean(day && !inv.venueId && day.others.length > 0);
  const allowed = manage && !inv.programmeId ? INVITATION_TRANSITIONS[inv.status] : [];
  const decided = inv.status === "ACCEPTED" || inv.status === "DECLINED";
  const history = manage ? await changeLog({ invitationIds: [inv.id] }, user.role, 20) : [];

  return (
    <>
      <PageHeader
        title={inv.eventTitle}
        description={fmt(t.from, { who: inviter(inv) })}
        back={{ href: "/invitations", label: dict.invitations.title }}
        actions={
          manage && (
            <div className="flex flex-wrap gap-2">
              {inv.status === "ACCEPTED" && !inv.programme && (
                <ButtonLink href={`/programmes/new?invitation=${inv.id}`}>
                  <CalendarPlus className="size-4" aria-hidden="true" /> {t.addToSchedule}
                </ButtonLink>
              )}
              <ButtonLink href={`/invitations/${inv.id}/edit`} variant="secondary">
                <Pencil className="size-4" aria-hidden="true" /> {dict.common.edit}
              </ButtonLink>
            </div>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {programme && (
            <Alert tone="success" title={t.onSchedule}>
              <Link href={`/programmes/${programme.id}`} className="font-semibold underline">
                {programme.title}
              </Link>
              {fmt(t.onScheduleRest, { day: longDay(programme.officialStart, locale), time: formatTime(programme.officialStart), status: dict.status[programme.status].toLowerCase() })}
            </Alert>
          )}
          {inv.status === "ACCEPTED" && !inv.programme && manage && (
            <Alert tone="info">{t.notScheduled}</Alert>
          )}

          <Card>
            <CardHeader title={t.decision} icon={<Mail />} action={<Badge tone={st.tone}>{dict.invitations.status[inv.status]}</Badge>} />
            <CardBody className="space-y-4">
              <dl>
                {inv.decisionNote && <Detail label={t.note}>{inv.decisionNote}</Detail>}
                {inv.decidedAt && <Detail label={t.decided}>{dt(inv.decidedAt)}</Detail>}
                <Detail label={t.replyToOrganisers}>
                  {inv.repliedAt ? (
                    fmt(t.sentAt, { when: dt(inv.repliedAt) })
                  ) : (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      {inv.replyBy ? fmt(t.notSentBy, { date: shortDate(inv.replyBy, locale) }) : t.notSent}
                      {urgency && <Badge tone={REPLY_URGENCY[urgency].tone}>{dict.invitations.urgency[urgency]}</Badge>}
                    </span>
                  )}
                </Detail>
              </dl>
              {manage && decided && (
                <LockForm action={markInvitationReplied}>
                  <input type="hidden" name="id" value={inv.id} />
                  <input type="hidden" name="sent" value={inv.repliedAt ? "0" : "1"} />
                  <button type="submit" className={buttonClass(inv.repliedAt ? "secondary" : "primary", "sm")}>
                    {inv.repliedAt ? t.markNotSent : inv.status === "ACCEPTED" ? t.markAcceptanceSent : t.markRegretSent}
                  </button>
                </LockForm>
              )}
              {allowed.length > 0 && <InvitationDecisionForm id={inv.id} allowed={allowed} />}
              {manage && inv.programme && <p className="text-sm text-muted">{t.fixed}</p>}
            </CardBody>
          </Card>

          {day && (
            <Card>
              <CardHeader
                title={t.thatDay}
                icon={<CalendarDays />}
                description={fmt(t.dayDesc, { name: inv.executive.name, day: longDay(inv.eventStart!, locale) }) + (inv.eventEnd ? "" : t.endUnknown)}
              />
              <CardBody className="space-y-4">
                {issues.length > 0 ? <IssueBar issues={issues} /> : <p className="text-sm font-semibold text-success-600">{t.noClash}</p>}
                {travelUnchecked && <p className="text-sm text-muted">{t.travelUnchecked}</p>}
                {day.others.length === 0 ? (
                  <p className="text-sm text-muted">{t.nothingElse}</p>
                ) : (
                  <ul className="divide-y divide-line text-sm">
                    {day.others.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                        <span className="tabular-nums font-semibold">
                          {formatTime(o.start)}–{formatTime(o.end)}
                        </span>
                        <ProgrammeLink id={o.id} className="min-w-0 flex-1 break-words hover:underline">
                          {o.title}
                          {o.venueName && <span className="text-muted"> · {o.venueName}</span>}
                        </ProgrammeLink>
                        <Badge tone={PROGRAMME_STATUS[o.status].tone}>{dict.status[o.status]}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}

          {history.length > 0 && (
            <Card>
              <CardHeader title={t.history} icon={<History />} />
              <CardBody>
                <ChangeList entries={history} show={10} />
              </CardBody>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title={t.details} />
            <CardBody>
              <dl>
                <Detail label={t.executive}>{inv.executive.name}</Detail>
                <Detail label={t.when}>
                  {inv.eventStart ? (
                    <>
                      {longDay(inv.eventStart, locale)}
                      <span className="block tabular-nums">
                        {formatTime(inv.eventStart)}
                        {inv.eventEnd ? `–${formatTime(inv.eventEnd)}` : ""}
                      </span>
                    </>
                  ) : (
                    t.dateNotFixed
                  )}
                </Detail>
                <Detail label={t.where}>
                  {inv.venue ? (
                    <>
                      {inv.venue.name}
                      {inv.venue.address && <span className="block text-sm font-normal text-muted">{inv.venue.address}</span>}
                    </>
                  ) : (
                    (inv.place ?? t.notGiven)
                  )}
                </Detail>
                <Detail label={t.invitedBy}>{inv.fromName}</Detail>
                {inv.organisation && <Detail label={t.organisation}>{inv.organisation}</Detail>}
                {inv.contactPhone && (
                  <Detail label={t.phone}>
                    <a href={`tel:${inv.contactPhone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 text-success-600 hover:underline">
                      <CallIcon /> {inv.contactPhone}
                    </a>
                  </Detail>
                )}
                <Detail label={t.received}>
                  {shortDate(inv.receivedOn, locale)} · {dict.invitations.channel[inv.channel]}
                </Detail>
                {inv.reference && <Detail label={t.reference}>{inv.reference}</Detail>}
                {inv.notes && (
                  <Detail label={t.notes}>
                    <span className="whitespace-pre-line font-normal">{inv.notes}</span>
                  </Detail>
                )}
              </dl>
            </CardBody>
          </Card>
          {manage && !inv.programmeId && (
            <LockForm action={deleteInvitation}>
              <input type="hidden" name="id" value={inv.id} />
              <ConfirmSubmit message={fmt(t.confirmDelete, { title: inv.eventTitle })}>{t.delete}</ConfirmSubmit>
            </LockForm>
          )}
        </div>
      </div>
    </>
  );
}
