import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, History, Lock, Image as ImageIcon, MapPin, MapPinned, Paperclip, Pencil, Users } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, Detail, PageHeader, buttonClass, cn } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { IssueBar } from "@/components/day-timeline";
import { EVERYONE, canManage, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { isStaffUser } from "@/server/staff-view";
import { StaffProgrammePage } from "../../_staff/programme";
import { prisma } from "@/lib/db";
import { EXECUTIVE_TRANSITIONS, JOURNEY_STATUS, PROGRAMME_TRANSITIONS, TASK_STATUS, formatPaise, mapsUrl } from "@/lib/labels";
import { formatTime, istDateKey, minutesBetween } from "@/lib/time";
import { getDayPlan, checkProgrammeSlot } from "@/server/day-plan";
import { formatBytes } from "@/lib/attachment-rules";
import { deleteProgramme, deleteProgrammeAttachment, withdrawChangeRequest } from "../actions";
import { DecideRequestForm } from "./change-request-forms";
import { StatusCard } from "./status-card";
import { PrivacyEditor } from "./privacy-editor";
import { choosesPeople } from "@/lib/programme-privacy";
import { privacyOptions, privacyState, privacyWas } from "@/server/programme-access";
import { scheduleClashes } from "@/server/programme-status";
import { fromStored, isProtected } from "@/lib/change-requests";
import { describeSlot, isScheduleApprover } from "@/server/change-requests";
import { AttachmentForm } from "./attachment-form";
import { LockForm } from "@/components/form";
import { MapFold } from "@/components/map-fold";
import { placeMapUrl } from "@/lib/google-maps";
import { embedKey } from "@/server/google-maps";
import { Avatar } from "@/components/avatar";
import { NO_CONTACT, staffContacts } from "@/server/staff";
import { contactsFor } from "@/server/programme-contacts";
import { CallButton } from "@/components/call-buttons";
import { ContactList } from "@/components/contact-list";
import { beforeItsDay, tooEarly } from "@/lib/programme-timing";
import { fmt, type Locale } from "@/i18n";
import { longDay, shortDay } from "@/i18n/dates";
import { dictionaryFor, getLocale } from "@/i18n/server";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { durationText } from "@/lib/issue-text";
import { extensionImpact } from "@/lib/extension-impact";
import { getDayPeople } from "@/server/day-people";
import { changeLog, type ChangeLogEntry } from "@/server/change-log";
import { actorName } from "@/lib/hidden-admin";
import type { FieldChange } from "@/lib/programme-changes";
import { pageViewer, seesProgramme } from "@/server/programme-privacy";

export async function generateMetadata(): Promise<Metadata> {
  return { title: dictionaryFor(await getLocale()).programme.title };
}

export default async function ProgrammePage({ params }: PageProps<"/programmes/[id]">) {
  const user = await requireUser(EVERYONE);
  const manage = canManage(user);
  const { id } = await params;
  if (isStaffUser(user)) return <StaffProgrammePage user={user} id={id} />;
  const p = await prisma.programme
    .findUnique({
      where: { id },
      include: {
        venue: true,
        executive: { include: { pas: { include: { user: { select: { id: true, name: true } } }, orderBy: { role: "asc" } } } },
        statusEvents: { include: { actor: { select: { name: true, role: true } } }, orderBy: { createdAt: "desc" }, take: 30 },
        tasks: { orderBy: { dueAt: "asc" } },
        expenses: { where: { status: "APPROVED" }, orderBy: { spentOn: "desc" } },
        attachments: { orderBy: { createdAt: "asc" }, select: { id: true, fileName: true, contentType: true, sizeBytes: true, createdAt: true } },
      },
    })
    .catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!p || (visible && !visible.includes(p.executiveId))) notFound();
  // A private programme opens only for those who see it whole (src/server/programme-privacy.ts).
  const viewer = await pageViewer(user);
  if (!(await seesProgramme(viewer, p.id))) notFound();

  const locale = await getLocale();
  const dictionary = dictionaryFor(locale);
  const t = dictionary.programme;
  const dateKey = istDateKey(p.officialStart);
  const [contactMap, paContacts, approver, pending, plan, day, changes] = await Promise.all([
    contactsFor([p.id]),
    // PAs of this executive: anyone who may see the programme may see them (src/server/staff.ts).
    staffContacts(p.executive.pas.map((a) => a.user.id)),
    manage ? isScheduleApprover(user, p.executiveId) : false,
    prisma.programmeChangeRequest.findMany({ where: { programmeId: p.id, status: "PENDING" }, include: { requestedBy: { select: { name: true, role: true } } }, orderBy: { createdAt: "asc" } }),
    getDayPlan(p.executive, dateKey, viewer),
    getDayPeople(p.executiveId, dateKey, locale),
    // What changed is for the office (the same as the brief's change log).
    manage ? changeLog({ programmeIds: [p.id] }, user.role, 30) : Promise.resolve([] as ChangeLogEntry[]),
  ]);
  const contacts = contactMap.get(p.id) ?? [];

  // Changes waiting for approval (src/lib/change-requests.ts).
  const pendingViews = await Promise.all(
    pending.map(async (r) => {
      const before = fromStored(r.before);
      const proposed = r.kind === "RESCHEDULE" ? fromStored(r.proposed) : null;
      const proposedVenue = proposed?.venueId ? ((await prisma.venue.findUnique({ where: { id: proposed.venueId }, select: { name: true } }))?.name ?? t.request.removedVenue) : null;
      const issues = approver && proposed ? (await checkProgrammeSlot(p.executive, { id: p.id, title: p.title, start: proposed.officialStart, end: proposed.officialEnd, venueId: proposed.venueId }, viewer)).issues : [];
      const clashes = Array.isArray(r.clashes) ? r.clashes.filter((c): c is string => typeof c === "string") : [];
      return { r, before, proposed, proposedVenue, issues, clashes };
    }),
  );

  const issues = plan.analysis.issues.filter((i) => i.programmeIds.includes(p.id));
  const journeysIn = plan.journeys.filter((j) => j.toProgrammeId === p.id);
  const journeysOut = plan.journeys.filter((j) => j.fromProgrammeId === p.id);
  const gapIn = plan.analysis.gaps.find((g) => g.toId === p.id);
  const gapOut = plan.analysis.gaps.find((g) => g.fromId === p.id);
  const nextUp = gapOut ? plan.analysis.programmes.find((x) => x.id === gapOut.toId) : undefined;
  const impact = extensionImpact(gapOut, nextUp ? { id: nextUp.id, title: nextUp.title, start: nextUp.start } : null);

  const forecast = plan.analysis.forecast[p.id];
  const lateBy = forecast && forecast.lateMinutes > 0 && ["DRAFT", "PLANNED", "CONFIRMED", "EN_ROUTE"].includes(p.status) ? forecast : null;
  const lateCause = lateBy?.causeId ? plan.analysis.programmes.find((x) => x.id === lateBy.causeId) : undefined;
  // The expected start is one of the alerts, unless the day's check already says it.
  const alerts = [
    ...issues,
    ...(lateBy && !issues.some((i) => i.kind === "KNOCK_ON_DELAY" && i.facts.b === p.title)
      ? [{ kind: "KNOCK_ON_DELAY" as const, severity: "warning" as const, facts: { a: lateCause?.title, b: p.title, late: lateBy.lateMinutes, expected: lateBy.start, bStart: p.officialStart } }]
      : []),
  ];
  // Cancelling has its own form (a reason is required). Only an approver takes a confirmed programme back to planning.
  // En route, started and completed only once its day has come (the server checks this too).
  const notYet = beforeItsDay(p.officialStart);
  const allowed = PROGRAMME_TRANSITIONS[p.status].filter(
    (s) =>
      !tooEarly(s, p.officialStart) &&
      s !== "CANCELLED" &&
      s !== "POSTPONED" &&
      (manage || EXECUTIVE_TRANSITIONS.includes(s)) &&
      (approver || !manage || !isProtected(p.status) || isProtected(s)) &&
      // Bringing back a cancelled or postponed programme: approvers only (src/server/programme-status.ts).
      (approver || (p.status !== "CANCELLED" && p.status !== "POSTPONED")),
  );
  // Back on the schedule from a draft, cancelled or postponed: a clash needs "Save anyway" and a reason.
  const offSchedule = p.status === "DRAFT" || p.status === "CANCELLED" || p.status === "POSTPONED";
  const activationClashes = manage && offSchedule && allowed.some((s) => s === "PLANNED" || s === "CONFIRMED") ? await scheduleClashes(p, viewer) : [];
  // Postponing needs a reason; a confirmed programme only by an approver (src/server/programme-status.ts).
  const canPostpone = manage && PROGRAMME_TRANSITIONS[p.status].includes("POSTPONED") && (approver || !isProtected(p.status));
  const canDelete = manage && (approver || p.status === "DRAFT" || p.status === "PLANNED");
  const canCancel = manage && PROGRAMME_TRANSITIONS[p.status].includes("CANCELLED");
  const canExtend = !notYet && p.status !== "COMPLETED" && p.status !== "CANCELLED" && p.status !== "POSTPONED";
  const map = p.venue ? mapsUrl(p.venue) : null;
  const mapOnPage = placeMapUrl(await embedKey(), p.venue);

  // Who is with the executive during this programme (the day's people whose time covers it), and who drives.
  const end = p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd;
  const along = day.people.filter((x) => !x.gone && (!x.from || x.from < end) && (!x.until || x.until > p.officialStart));
  const driverName = day.dayDriver ? (day.options.find((o) => o.key === day.dayDriver)?.name ?? null) : null;
  const primary = p.executive.pas.find((a) => a.role === "PRIMARY");
  const otherPas = p.executive.pas.filter((a) => a.role !== "PRIMARY");
  const dur = (m: number) => durationText(m, locale);
  // Who sees it: every reader of a private programme is told; the Admins may change it.
  const choosesWho = choosesPeople(user.role);
  const privacy = choosesWho || p.privacy !== "OPEN" ? await privacyState(p.id) : null;
  const privacyChoice = choosesWho && privacy ? await privacyOptions(p.executiveId, locale) : [];

  return (
    <>
      <PageHeader
        title={p.title}
        description={`${p.kind === "OFFICIAL" ? "" : `${dictionary.programmeForm.kinds[p.kind]} · `}${longDay(p.officialStart, locale)} · ${formatTime(p.officialStart)}–${formatTime(p.officialEnd)}`}
        back={{ href: "/programmes", label: t.back }}
        actions={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href={`/programmes/${p.id}/brief`} variant="secondary">
              <FileText className="size-4" aria-hidden="true" /> {t.brief}
            </ButtonLink>
            {manage && (
              <ButtonLink href={`/programmes/${p.id}/edit`} variant="secondary">
                <Pencil className="size-4" aria-hidden="true" /> {t.edit}
              </ButtonLink>
            )}
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <IssueBar issues={alerts} />

          {privacy && (choosesWho || privacy.privacy !== "OPEN") && (
            <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-2.5">
              <Lock className={cn("size-4 shrink-0", privacy.privacy === "OPEN" ? "text-muted" : "text-brand-700")} aria-hidden="true" />
              <p className="min-w-0 flex-1 text-sm">
                <span className="font-semibold">{privacy.privacy === "OPEN" ? t.privacy.open : privacy.privacy === "BUSY" ? t.privacy.badgeBusy : t.privacy.badgeHidden}</span>
                {privacy.privacy === "OPEN" ? (
                  <span className="text-muted"> · {t.privacy.shown}</span>
                ) : (
                  choosesWho && <span className="text-muted"> · {t.privacy.people}: {privacy.keys.map((k) => privacyChoice.find((o) => o.key === k)?.name).filter(Boolean).join(", ") || t.privacy.nobody}</span>
                )}
              </p>
              {choosesWho && <PrivacyEditor id={p.id} privacy={privacy.privacy} keys={privacy.keys} was={privacyWas(privacy)} options={privacyChoice} />}
            </div>
          )}

          {pendingViews.map(({ r, before, proposed, proposedVenue, issues, clashes }) => (
            <Card key={r.id}>
              <CardHeader title={r.kind === "CANCEL" ? t.request.cancel : t.request.move} icon={<History />} action={<Badge tone="warning">{t.request.pending}</Badge>} />
              <CardBody className="space-y-4">
                <dl>
                  {before && (
                    <Detail label={t.request.now}>
                      {describeSlot(before)}
                      {p.venue ? ` · ${p.venue.name}` : ""}
                    </Detail>
                  )}
                  {proposed && (
                    <Detail label={t.request.proposed}>
                      {describeSlot(proposed)}
                      {proposed.venueId !== before?.venueId ? ` · ${proposedVenue ?? t.request.noVenue}` : p.venue ? ` · ${p.venue.name}` : ""}
                    </Detail>
                  )}
                  <Detail label={t.request.reason}>{r.reason}</Detail>
                  <Detail label={t.request.askedBy}>
                    {[actorName(r.requestedBy, user.role), `${shortDay(r.createdAt, locale)} ${formatTime(r.createdAt)}`].filter(Boolean).join(", ")}
                  </Detail>
                  {clashes.length > 0 && <Detail label={t.request.clashes}>{clashes.join(" ")}</Detail>}
                </dl>
                {approver && r.requestedById !== user.id ? (
                  <>
                    <IssueBar issues={issues} open />
                    <DecideRequestForm requestId={r.id} />
                  </>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm text-muted">{t.request.waiting}</p>
                    {r.requestedById === user.id && (
                      <LockForm action={withdrawChangeRequest}>
                        <input type="hidden" name="id" value={r.id} />
                        <button type="submit" className={buttonClass("secondary", "sm")}>
                          {t.request.withdraw}
                        </button>
                      </LockForm>
                    )}
                  </div>
                )}
              </CardBody>
            </Card>
          ))}

          <StatusCard
            programme={p}
            allowed={allowed}
            clashes={activationClashes}
            canPostpone={canPostpone}
            cancel={!canCancel ? "no" : isProtected(p.status) && !approver ? "ask" : "yes"}
            canExtend={canExtend}
            canReset={manage}
            notYet={notYet}
            impact={impact}
          />

          <Card>
            <CardHeader
              title={t.people.title}
              icon={<Users />}
              action={
                manage && (
                  <Link href={`/calendar?view=day&date=${dateKey}&exec=${p.executiveId}`} className="text-sm font-semibold text-brand-700 hover:underline">
                    {t.people.change}
                  </Link>
                )
              }
            />
            <CardBody>
              <dl>
                <Detail label={t.people.inCharge}>
                  {primary ? <PaRow pa={primary.user} contact={paContacts.get(primary.user.id) ?? NO_CONTACT} t={t} /> : <span className="font-normal text-muted">{t.people.noPrimary}</span>}
                </Detail>
                <Detail label={fmt(t.people.with, { name: p.executive.name })}>
                  {along.length === 0 && !driverName && day.drivers.length === 0 ? (
                    <span className="font-normal text-muted">{t.people.nobody}</span>
                  ) : (
                    <ul className="space-y-1">
                      {driverName && (
                        <li>
                          {driverName} <span className="font-normal text-muted">· {t.people.driver}</span>
                        </li>
                      )}
                      {day.drivers.map((d) => (
                        <li key={d.key}>
                          {d.name} <span className="font-normal text-muted">· {t.people.drives}</span>
                        </li>
                      ))}
                      {along.map((x) => (
                        <li key={x.key}>
                          {x.name}
                          {(x.from || x.until) && (
                            <span className="font-normal text-muted">
                              {" "}
                              · {x.from ? formatTime(x.from) : ""}–{x.until ? formatTime(x.until) : ""}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </Detail>
                {otherPas.length > 0 && (
                  <Detail label={t.people.otherPas}>
                    <ul className="space-y-2">
                      {otherPas.map((a) => (
                        <li key={a.id}>
                          <PaRow pa={a.user} contact={paContacts.get(a.user.id) ?? NO_CONTACT} t={t} />
                        </li>
                      ))}
                    </ul>
                  </Detail>
                )}
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={t.travel.title} icon={<MapPinned />} description={t.travel.desc} />
            <CardBody className="space-y-3">
              <TravelLink
                label={t.travel.arriving}
                journeys={journeysIn}
                gapText={gapIn ? gapSummary(gapIn, t, dur) : null}
                planHref={gapIn && !gapIn.journeyId && gapIn.travelMinutes !== 0 && manage ? `/travel/new?from=${gapIn.fromId}&to=${p.id}` : null}
                t={t}
              />
              <TravelLink
                label={t.travel.leaving}
                journeys={journeysOut}
                gapText={gapOut ? gapSummary(gapOut, t, dur) : null}
                planHref={gapOut && !gapOut.journeyId && gapOut.travelMinutes !== 0 && manage ? `/travel/new?from=${p.id}&to=${gapOut.toId}` : null}
                t={t}
              />
            </CardBody>
          </Card>

          {(p.attachments.length > 0 || manage) && (
            <Card>
              <CardHeader title={t.files.title} icon={<Paperclip />} description={t.files.desc} />
              <CardBody className="space-y-4">
                {p.attachments.length === 0 ? (
                  <p className="text-sm text-muted">{t.files.none}</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {p.attachments.map((a) => (
                      <li key={a.id} className="flex items-center gap-3 py-2">
                        {a.contentType.startsWith("image/") ? <ImageIcon className="size-5 shrink-0 text-muted" aria-hidden="true" /> : <FileText className="size-5 shrink-0 text-muted" aria-hidden="true" />}
                        <a href={`/api/attachments/${a.id}`} target="_blank" rel="noopener" className="min-w-0 flex-1 break-words text-sm font-semibold text-brand-700 hover:underline">
                          {a.fileName}
                          <span className="block text-xs font-normal text-muted">
                            {a.contentType === "application/pdf" ? t.files.pdf : t.files.photo} · {formatBytes(a.sizeBytes)} · {shortDay(a.createdAt, locale)} {formatTime(a.createdAt)}
                          </span>
                        </a>
                        {manage && (
                          <LockForm action={deleteProgrammeAttachment}>
                            <input type="hidden" name="id" value={a.id} />
                            <ConfirmSubmit message={fmt(t.files.removeAsk, { name: a.fileName })} variant="secondary">
                              {t.files.remove}
                            </ConfirmSubmit>
                          </LockForm>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {manage && <AttachmentForm programmeId={p.id} />}
              </CardBody>
            </Card>
          )}

          {(p.tasks.length > 0 || manage) && (
            <Card>
              <CardHeader
                title={t.tasks.title}
                action={
                  manage && (
                    <Link href={`/tasks/new?programme=${p.id}`} className="text-sm font-semibold text-brand-700 hover:underline">
                      {t.tasks.add}
                    </Link>
                  )
                }
              />
              <CardBody>
                {p.tasks.length === 0 ? (
                  <p className="text-sm text-muted">{t.tasks.none}</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {p.tasks.map((task) => (
                      <li key={task.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <span className={task.status === "DONE" ? "text-muted line-through" : "font-medium"}>{task.title}</span>
                        <Badge tone={TASK_STATUS[task.status].tone}>{t.taskStatus[task.status]}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}

          {manage && p.expenses.length > 0 && (
            <Card>
              <CardHeader title={t.money.title} description={formatPaise(p.expenses.reduce((s, e) => s + e.amountPaise, 0))} />
              <CardBody>
                <ul className="divide-y divide-line text-sm">
                  {p.expenses.map((e) => (
                    <li key={e.id} className="flex justify-between gap-3 py-2">
                      <span className="min-w-0 break-words">{e.description}</span>
                      <span className="font-semibold tabular-nums">{formatPaise(e.amountPaise)}</span>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title={t.details.title} icon={<MapPin />} />
            <CardBody>
              <dl>
                <Detail label={t.details.executive}>{p.executive.name}</Detail>
                <Detail label={t.details.venue}>
                  {p.venue ? (
                    <>
                      {p.venue.name}
                      {p.venue.address && <span className="block text-sm font-normal text-muted">{p.venue.address}</span>}
                      {map && (
                        <a href={map} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm font-semibold text-brand-700 hover:underline">
                          {t.details.maps}
                        </a>
                      )}
                      <MapFold url={mapOnPage} name={p.venue.name} />
                    </>
                  ) : (
                    <span className="text-warning-600">{t.details.noVenue}</span>
                  )}
                </Detail>
                <Detail label={t.details.time}>
                  {formatTime(p.officialStart)} – {formatTime(p.officialEnd)} ({dur(minutesBetween(p.officialStart, p.officialEnd))})
                </Detail>
                {contacts.length > 0 && (
                  <Detail label={t.details.contacts}>
                    <ContactList contacts={contacts} />
                  </Detail>
                )}
                {p.description && (
                  <Detail label={t.details.description}>
                    <span className="whitespace-pre-line font-normal">{p.description}</span>
                  </Detail>
                )}
                {p.notes && (
                  <Detail label={t.details.notes}>
                    <span className="whitespace-pre-line font-normal">{p.notes}</span>
                  </Detail>
                )}
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={t.history.title} icon={<History />} />
            <CardBody className="space-y-5">
              <section aria-label={t.history.status}>
                {manage && <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{t.history.status}</h3>}
                <ol className="space-y-3 border-l border-line pl-4">
                  {p.statusEvents.map((e) => (
                    <li key={e.id} className="relative text-sm">
                      <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-brand-600" aria-hidden="true" />
                      <p className="font-semibold">
                        {e.minutes && e.newEnd
                          ? fmt(t.history.added, { n: e.minutes, time: formatTime(e.newEnd) })
                          : e.fromStatus && e.fromStatus !== e.toStatus
                            ? `${dictionary.status[e.fromStatus]} → ${dictionary.status[e.toStatus]}`
                            : !e.fromStatus && e.note === "Created"
                              ? `${t.history.created} · ${dictionary.status[e.toStatus]}`
                              : (e.note ?? dictionary.status[e.toStatus])}
                      </p>
                      {e.fromStatus && e.fromStatus !== e.toStatus && e.note && <p className="break-words text-muted">{e.note}</p>}
                      <p className="text-xs text-muted">
                        {shortDay(e.createdAt, locale)} {formatTime(e.createdAt)}
                        {actorName(e.actor, user.role) ? ` · ${actorName(e.actor, user.role)}` : ""}
                      </p>
                    </li>
                  ))}
                </ol>
              </section>
              {manage && (
                <section aria-label={t.history.changes}>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{t.history.changes}</h3>
                  {changes.length === 0 ? (
                    <p className="text-sm text-muted">{t.history.noChanges}</p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {changes.map((c) => (
                        <li key={c.id} className="py-2 text-sm">
                          {c.changes.length > 0 ? (
                            <ul className="space-y-0.5">
                              {c.changes.map((f) => (
                                <li key={f.field} className="break-words">
                                  <span className="font-semibold">{t.history.field[f.field]}:</span> {changeText(f, t, locale)}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="break-words">{c.summary}</p>
                          )}
                          <p className="text-xs text-muted">
                            {shortDay(c.at, locale)} {formatTime(c.at)}
                            {c.actor && ` · ${c.actor === "System" ? t.history.system : c.actor}`}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </CardBody>
          </Card>

          {canDelete && (
            <LockForm action={deleteProgramme} className="flex justify-end">
              <input type="hidden" name="id" value={p.id} />
              <ConfirmSubmit message={t.removeAsk}>{t.remove}</ConfirmSubmit>
            </LockForm>
          )}
        </div>
      </div>
    </>
  );
}

type T = Dictionary["programme"];

function PaRow({ pa, contact, t }: { pa: { id: string; name: string }; contact: typeof NO_CONTACT; t: T }) {
  return (
    <span className="flex items-center gap-3">
      <Avatar userId={pa.id} name={pa.name} photoVersion={contact.photoVersion} size="sm" />
      <span className="min-w-0 flex-1 truncate">{pa.name}</span>
      {contact.phone && (
        <CallButton phone={contact.phone} label={fmt(t.people.call, { name: pa.name })}>
          {t.people.callShort}
        </CallButton>
      )}
    </span>
  );
}

/** "Start: 10:00 → 10:30"; a time on another day carries its day. Description and notes: "changed". */
function changeText(f: FieldChange, t: T, locale: Locale): string {
  if (f.field === "description" || f.field === "notes") return t.history.changed;
  const show = (v: string | null, other: string | null) => {
    if (v === null) return t.history.empty;
    if (f.field !== "officialStart" && f.field !== "officialEnd") return v;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return v;
    const sameDay = other !== null && !Number.isNaN(new Date(other).getTime()) && istDateKey(new Date(other)) === istDateKey(d);
    return sameDay ? formatTime(d) : `${shortDay(d, locale)} ${formatTime(d)}`;
  };
  return fmt(t.history.fromTo, { before: show(f.before, f.after), after: show(f.after, f.before) });
}

function gapSummary(
  g: { status: string; availableMinutes: number; travelMinutes: number | null; breakMinutes: number; leaveBy: Date | null },
  t: T,
  dur: (m: number) => string,
) {
  const tea = g.breakMinutes ? ` · ${fmt(t.travel.tea, { tea: dur(g.breakMinutes) })}` : "";
  if (g.travelMinutes === null) return fmt(t.travel.unplanned, { free: dur(Math.max(0, g.availableMinutes)) }) + tea;
  if (g.travelMinutes === 0) return t.travel.sameVenue + tea;
  const free = g.availableMinutes >= 0 ? fmt(t.travel.free, { free: dur(g.availableMinutes) }) : t.travel.overlap;
  return `${fmt(t.travel.trip, { travel: dur(g.travelMinutes) })}${tea} · ${free}${g.leaveBy && g.travelMinutes ? ` · ${fmt(t.travel.leaveBy, { time: formatTime(g.leaveBy) })}` : ""}`;
}

function TravelLink({
  label,
  journeys,
  gapText,
  planHref,
  t,
}: {
  label: string;
  journeys: { id: string; origin: string; destination: string; plannedDeparture: Date; status: keyof typeof JOURNEY_STATUS }[];
  gapText: string | null;
  planHref: string | null;
  t: T;
}) {
  return (
    <div className="rounded-lg border border-line p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      {journeys.length > 0 ? (
        journeys.map((j) => (
          <Link key={j.id} href={`/travel/${j.id}`} className="mt-1 flex items-center justify-between gap-2 hover:underline">
            <span className="min-w-0 break-words text-sm font-semibold">
              {j.origin} → {j.destination} · {formatTime(j.plannedDeparture)}
            </span>
            <Badge tone={JOURNEY_STATUS[j.status].tone}>{t.journeyStatus[j.status]}</Badge>
          </Link>
        ))
      ) : (
        <p className="mt-1 text-sm text-muted">{gapText ?? t.travel.noLink}</p>
      )}
      {journeys.length > 0 && gapText && <p className="mt-1 text-xs text-muted">{gapText}</p>}
      {planHref && (
        <Link href={planHref} className="mt-1 inline-block text-sm font-semibold text-brand-700 hover:underline">
          {t.travel.plan}
        </Link>
      )}
    </div>
  );
}

