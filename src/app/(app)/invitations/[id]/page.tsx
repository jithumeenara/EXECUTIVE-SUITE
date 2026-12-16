import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import { ChangeList } from "@/components/change-list";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, CalendarPlus, History, Mail, Pencil } from "lucide-react";
import { CallIcon } from "@/components/call-buttons";
import { Alert, Badge, ButtonLink, Card, CardBody, CardHeader, Detail, PageHeader, buttonClass } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { IssueBar } from "@/components/day-timeline";
import { canManage, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { INVITATION_CHANNEL, INVITATION_STATUS, INVITATION_TRANSITIONS, REPLY_URGENCY, inviter, replyUrgency } from "@/lib/invitations";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { addMinutes, formatDate, formatDateTime, formatLongDay, formatTime, toInputDate, todayKey } from "@/lib/time";
import { changeLog } from "@/server/change-log";
import { checkProgrammeSlot } from "@/server/day-plan";
import { deleteInvitation, markInvitationReplied } from "../actions";
import { InvitationDecisionForm } from "../invitation-forms";

export const metadata: Metadata = { title: "Invitation" };

export default async function InvitationPage({ params }: PageProps<"/invitations/[id]">) {
  const user = await requireUser();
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

  const st = INVITATION_STATUS[inv.status];
  const urgency = replyUrgency({ status: inv.status, replyBy: inv.replyBy ? toInputDate(inv.replyBy) : null, replied: Boolean(inv.repliedAt) }, todayKey());
  // The executive's day at the invited time, with the same clash check as a new programme.
  const assumedEnd = inv.eventStart ? (inv.eventEnd ?? addMinutes(inv.eventStart, 60)) : null;
  const day =
    inv.eventStart && assumedEnd && !inv.programme
      ? await checkProgrammeSlot(inv.executive, { title: inv.eventTitle, start: inv.eventStart, end: assumedEnd, venueId: inv.venueId })
      : null;
  // "No venue" is not a clash: say it once, only when there is other travel to check.
  const issues = day ? day.issues.filter((i) => i.kind !== "MISSING_VENUE") : [];
  const travelUnchecked = Boolean(day && !inv.venueId && day.others.length > 0);
  const allowed = manage && !inv.programmeId ? INVITATION_TRANSITIONS[inv.status] : [];
  const decided = inv.status === "ACCEPTED" || inv.status === "DECLINED";
  const history = manage ? await changeLog({ invitationIds: [inv.id] }, 20) : [];

  return (
    <>
      <PageHeader
        title={inv.eventTitle}
        description={`Invitation from ${inviter(inv)}`}
        back={{ href: "/invitations", label: "Invitations" }}
        actions={
          manage && (
            <div className="flex flex-wrap gap-2">
              {inv.status === "ACCEPTED" && !inv.programme && (
                <ButtonLink href={`/programmes/new?invitation=${inv.id}`}>
                  <CalendarPlus className="size-4" aria-hidden="true" /> Add to schedule
                </ButtonLink>
              )}
              <ButtonLink href={`/invitations/${inv.id}/edit`} variant="secondary">
                <Pencil className="size-4" aria-hidden="true" /> Edit
              </ButtonLink>
            </div>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {inv.programme && (
            <Alert tone="success" title="On the schedule">
              <Link href={`/programmes/${inv.programme.id}`} className="font-semibold underline">
                {inv.programme.title}
              </Link>
              , {formatLongDay(inv.programme.officialStart)} at {formatTime(inv.programme.officialStart)} ({PROGRAMME_STATUS[inv.programme.status].label.toLowerCase()}).
            </Alert>
          )}
          {inv.status === "ACCEPTED" && !inv.programme && manage && (
            <Alert tone="info">Accepted but not on the schedule yet. Use “Add to schedule”: the programme form opens with these details and checks for clashes.</Alert>
          )}

          <Card>
            <CardHeader title="Decision" icon={<Mail />} action={<Badge tone={st.tone}>{st.label}</Badge>} />
            <CardBody className="space-y-4">
              <dl>
                {inv.decisionNote && <Detail label="Note">{inv.decisionNote}</Detail>}
                {inv.decidedAt && <Detail label="Decided">{formatDateTime(inv.decidedAt)}</Detail>}
                <Detail label="Reply to organisers">
                  {inv.repliedAt ? (
                    `Sent ${formatDateTime(inv.repliedAt)}`
                  ) : (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      {inv.replyBy ? `Not sent yet. Reply by ${formatDate(inv.replyBy)}` : "Not sent yet"}
                      {urgency && <Badge tone={REPLY_URGENCY[urgency].tone}>{REPLY_URGENCY[urgency].label}</Badge>}
                    </span>
                  )}
                </Detail>
              </dl>
              {manage && decided && (
                <LockForm action={markInvitationReplied}>
                  <input type="hidden" name="id" value={inv.id} />
                  <input type="hidden" name="sent" value={inv.repliedAt ? "0" : "1"} />
                  <button type="submit" className={buttonClass(inv.repliedAt ? "secondary" : "primary", "sm")}>
                    {inv.repliedAt ? "Mark reply as not sent" : `Mark ${inv.status === "ACCEPTED" ? "acceptance" : "regret"} as sent`}
                  </button>
                </LockForm>
              )}
              {allowed.length > 0 && <InvitationDecisionForm id={inv.id} allowed={allowed} />}
              {manage && inv.programme && <p className="text-sm text-muted">The decision is fixed once the programme exists. To call it off, cancel or postpone the programme.</p>}
            </CardBody>
          </Card>

          {day && (
            <Card>
              <CardHeader
                title="That day"
                icon={<CalendarDays />}
                description={`${inv.executive.name}'s schedule on ${formatLongDay(inv.eventStart!)}${inv.eventEnd ? "" : ". The end time is not known, so one hour is assumed."}`}
              />
              <CardBody className="space-y-4">
                {issues.length > 0 ? <IssueBar issues={issues} /> : <p className="text-sm font-semibold text-success-600">No clash with the schedule.</p>}
                {travelUnchecked && <p className="text-sm text-muted">The place is not in the venue list, so travel time to and from the other programmes cannot be checked.</p>}
                {day.others.length === 0 ? (
                  <p className="text-sm text-muted">Nothing else on the schedule that day.</p>
                ) : (
                  <ul className="divide-y divide-line text-sm">
                    {day.others.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                        <span className="tabular-nums font-semibold">
                          {formatTime(o.start)}–{formatTime(o.end)}
                        </span>
                        <Link href={`/programmes/${o.id}`} className="min-w-0 flex-1 break-words hover:underline">
                          {o.title}
                          {o.venueName && <span className="text-muted"> · {o.venueName}</span>}
                        </Link>
                        <Badge tone={PROGRAMME_STATUS[o.status].tone}>{PROGRAMME_STATUS[o.status].label}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}

          {history.length > 0 && (
            <Card>
              <CardHeader title="History" icon={<History />} />
              <CardBody>
                <ChangeList entries={history} show={10} />
              </CardBody>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <dl>
                <Detail label="Executive">{inv.executive.name}</Detail>
                <Detail label="When">
                  {inv.eventStart ? (
                    <>
                      {formatLongDay(inv.eventStart)}
                      <span className="block tabular-nums">
                        {formatTime(inv.eventStart)}
                        {inv.eventEnd ? `–${formatTime(inv.eventEnd)}` : ""}
                      </span>
                    </>
                  ) : (
                    "Date not fixed"
                  )}
                </Detail>
                <Detail label="Where">
                  {inv.venue ? (
                    <>
                      {inv.venue.name}
                      {inv.venue.address && <span className="block text-sm font-normal text-muted">{inv.venue.address}</span>}
                    </>
                  ) : (
                    (inv.place ?? "Not given")
                  )}
                </Detail>
                <Detail label="Invited by">{inv.fromName}</Detail>
                {inv.organisation && <Detail label="Organisation">{inv.organisation}</Detail>}
                {inv.contactPhone && (
                  <Detail label="Phone">
                    <a href={`tel:${inv.contactPhone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 text-success-600 hover:underline">
                      <CallIcon /> {inv.contactPhone}
                    </a>
                  </Detail>
                )}
                <Detail label="Received">
                  {formatDate(inv.receivedOn)} · {INVITATION_CHANNEL[inv.channel]}
                </Detail>
                {inv.reference && <Detail label="Letter or file number">{inv.reference}</Detail>}
                {inv.notes && (
                  <Detail label="Notes">
                    <span className="whitespace-pre-line font-normal">{inv.notes}</span>
                  </Detail>
                )}
              </dl>
            </CardBody>
          </Card>
          {manage && !inv.programmeId && (
            <LockForm action={deleteInvitation}>
              <input type="hidden" name="id" value={inv.id} />
              <ConfirmSubmit message={`Delete the invitation “${inv.eventTitle}” from the register?`}>Delete invitation</ConfirmSubmit>
            </LockForm>
          )}
        </div>
      </div>
    </>
  );
}
