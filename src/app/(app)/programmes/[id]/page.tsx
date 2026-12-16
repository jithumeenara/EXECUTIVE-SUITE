import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Clock,
  FileText,
  History,
  Image as ImageIcon,
  MapPin,
  MapPinned,
  Paperclip,
  Pencil,
  Phone,
} from "lucide-react";
import {
  Alert,
  Badge,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Detail,
  PageHeader,
  buttonClass,
} from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { IssueList } from "@/components/day-timeline";
import { EVERYONE, canManage, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { isStaffUser } from "@/server/staff-view";
import { StaffProgrammePage } from "../../_staff/programme";
import { prisma } from "@/lib/db";
import {
  EXECUTIVE_TRANSITIONS,
  JOURNEY_STATUS,
  PROGRAMME_STATUS,
  PROGRAMME_TRANSITIONS,
  TASK_STATUS,
  formatPaise,
  mapsUrl,
} from "@/lib/labels";
import {
  formatDateTime,
  formatDuration,
  formatLongDay,
  formatTime,
  istDateKey,
  minutesBetween,
} from "@/lib/time";
import { getDayPlan } from "@/server/day-plan";
import { formatBytes } from "@/lib/attachment-rules";
import {
  changeProgrammeStatus,
  clearExtension,
  deleteProgramme,
  deleteProgrammeAttachment,
  extendProgramme,
  withdrawChangeRequest,
} from "../actions";
import {
  ActivateProgrammeForm,
  CancelProgrammeForm,
  DecideRequestForm,
  PostponeProgrammeForm,
} from "./change-request-forms";
import { scheduleClashes } from "@/server/programme-status";
import { fromStored, isProtected } from "@/lib/change-requests";
import { describeSlot, isScheduleApprover } from "@/server/change-requests";
import { checkProgrammeSlot } from "@/server/day-plan";
import { AttachmentForm } from "./attachment-form";
import { LockForm, QuickActionForm } from "@/components/form";
import { Avatar } from "@/components/avatar";
import { NO_CONTACT, staffContacts } from "@/server/staff";
import { contactsFor } from "@/server/programme-contacts";
import { ContactList } from "@/components/contact-list";
import { beforeItsDay, tooEarly } from "@/lib/programme-timing";

export const metadata: Metadata = { title: "Programme" };

export default async function ProgrammePage({
  params,
}: PageProps<"/programmes/[id]">) {
  const user = await requireUser(EVERYONE);
  const manage = canManage(user);
  const { id } = await params;
  if (isStaffUser(user)) return <StaffProgrammePage user={user} id={id} />;
  const p = await prisma.programme
    .findUnique({
      where: { id },
      include: {
        venue: true,
        executive: {
          include: {
            pas: {
              include: { user: { select: { id: true, name: true } } },
              orderBy: { role: "asc" },
            },
          },
        },
        statusEvents: {
          include: { actor: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
          take: 30,
        },
        tasks: { orderBy: { dueAt: "asc" } },
        expenses: { orderBy: { spentOn: "desc" } },
        attachments: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            fileName: true,
            contentType: true,
            sizeBytes: true,
            createdAt: true,
          },
        },
      },
    })
    .catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!p || (visible && !visible.includes(p.executiveId))) notFound();
  const contacts = (await contactsFor([p.id])).get(p.id) ?? [];

  // PAs of this executive: anyone who may see the programme may see them (src/server/staff.ts).
  const paContacts = await staffContacts(p.executive.pas.map((a) => a.user.id));
  // Changes waiting for approval (src/lib/change-requests.ts).
  const approver = manage && (await isScheduleApprover(user, p.executiveId));
  const pending = await prisma.programmeChangeRequest.findMany({
    where: { programmeId: p.id, status: "PENDING" },
    include: { requestedBy: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  const pendingViews = await Promise.all(
    pending.map(async (r) => {
      const before = fromStored(r.before);
      const proposed = r.kind === "RESCHEDULE" ? fromStored(r.proposed) : null;
      const proposedVenue = proposed?.venueId
        ? ((
            await prisma.venue.findUnique({
              where: { id: proposed.venueId },
              select: { name: true },
            })
          )?.name ?? "A removed venue")
        : null;
      const issues =
        approver && proposed
          ? (
              await checkProgrammeSlot(p.executive, {
                id: p.id,
                title: p.title,
                start: proposed.officialStart,
                end: proposed.officialEnd,
                venueId: proposed.venueId,
              })
            ).issues
          : [];
      const clashes = Array.isArray(r.clashes)
        ? r.clashes.filter((c): c is string => typeof c === "string")
        : [];
      return { r, before, proposed, proposedVenue, issues, clashes };
    }),
  );
  const plan = await getDayPlan(p.executive, istDateKey(p.officialStart));
  const issues = plan.analysis.issues.filter((i) =>
    i.programmeIds.includes(p.id),
  );
  const journeysIn = plan.journeys.filter((j) => j.toProgrammeId === p.id);
  const journeysOut = plan.journeys.filter((j) => j.fromProgrammeId === p.id);
  const gapIn = plan.analysis.gaps.find((g) => g.toId === p.id);
  const gapOut = plan.analysis.gaps.find((g) => g.fromId === p.id);

  const forecast = plan.analysis.forecast[p.id];
  const lateBy =
    forecast &&
    forecast.lateMinutes > 0 &&
    ["DRAFT", "PLANNED", "CONFIRMED", "EN_ROUTE"].includes(p.status)
      ? forecast
      : null;
  const lateCause = lateBy?.causeId
    ? plan.analysis.programmes.find((x) => x.id === lateBy.causeId)
    : undefined;
  const st = PROGRAMME_STATUS[p.status];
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
  const offSchedule =
    p.status === "DRAFT" ||
    p.status === "CANCELLED" ||
    p.status === "POSTPONED";
  const activationClashes =
    manage &&
    offSchedule &&
    allowed.some((s) => s === "PLANNED" || s === "CONFIRMED")
      ? await scheduleClashes(p)
      : [];
  // Postponing needs a reason; a confirmed programme only by an approver (src/server/programme-status.ts).
  const canPostpone =
    manage &&
    PROGRAMME_TRANSITIONS[p.status].includes("POSTPONED") &&
    (approver || !isProtected(p.status));
  const canDelete =
    manage && (approver || p.status === "DRAFT" || p.status === "PLANNED");
  const canCancel =
    manage && PROGRAMME_TRANSITIONS[p.status].includes("CANCELLED");
  const extended = p.expectedEnd && p.expectedEnd > p.officialEnd;
  const shownEnd = (p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd).toISOString();
  const canExtend =
    !notYet &&
    p.status !== "COMPLETED" &&
    p.status !== "CANCELLED" &&
    p.status !== "POSTPONED";
  const map = p.venue ? mapsUrl(p.venue) : null;

  return (
    <>
      <PageHeader
        title={p.title}
        description={`${formatLongDay(p.officialStart)} · ${formatTime(p.officialStart)}–${formatTime(p.officialEnd)}`}
        back={{ href: "/programmes", label: "Programmes" }}
        actions={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href={`/programmes/${p.id}/brief`} variant="secondary">
              <FileText className="size-4" aria-hidden="true" /> Brief
            </ButtonLink>
            {manage && (
              <ButtonLink href={`/programmes/${p.id}/edit`} variant="secondary">
                <Pencil className="size-4" aria-hidden="true" /> Edit
              </ButtonLink>
            )}
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {issues.length > 0 && <IssueList issues={issues} />}
          {lateBy && (
            <Alert tone="warning">
              Expected to start about {formatTime(lateBy.start)},{" "}
              {formatDuration(lateBy.lateMinutes)} late
              {lateCause ? (
                <> because of the delay from “{lateCause.title}”</>
              ) : null}
              . The official time stays {formatTime(p.officialStart)}; tell the
              organisers if needed.
            </Alert>
          )}

          {pendingViews.map(
            ({ r, before, proposed, proposedVenue, issues, clashes }) => (
              <Card key={r.id}>
                <CardHeader
                  title={
                    r.kind === "CANCEL"
                      ? "Cancellation waiting for approval"
                      : "New time waiting for approval"
                  }
                  icon={<History />}
                  action={<Badge tone="warning">Pending</Badge>}
                />
                <CardBody className="space-y-4">
                  <dl>
                    {before && (
                      <Detail label="Now">
                        {describeSlot(before)}
                        {p.venue ? ` · ${p.venue.name}` : ""}
                      </Detail>
                    )}
                    {proposed && (
                      <Detail label="Proposed">
                        {describeSlot(proposed)}
                        {proposed.venueId !== before?.venueId
                          ? ` · ${proposedVenue ?? "No venue"}`
                          : p.venue
                            ? ` · ${p.venue.name}`
                            : ""}
                      </Detail>
                    )}
                    <Detail label="Reason">{r.reason}</Detail>
                    <Detail label="Asked by">
                      {r.requestedBy.name}, {formatDateTime(r.createdAt)}
                    </Detail>
                    {clashes.length > 0 && (
                      <Detail label="Clashes accepted">
                        {clashes.join(" ")}
                      </Detail>
                    )}
                  </dl>
                  {approver && r.requestedById !== user.id ? (
                    <>
                      {issues.length > 0 && <IssueList issues={issues} />}
                      <DecideRequestForm requestId={r.id} />
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      <p className="text-sm text-muted">
                        Waiting for the Primary PA or Lead PA. Nothing changes
                        until they approve.
                      </p>
                      {r.requestedById === user.id && (
                        <LockForm action={withdrawChangeRequest}>
                          <input type="hidden" name="id" value={r.id} />
                          <button
                            type="submit"
                            className={buttonClass("secondary", "sm")}
                          >
                            Withdraw request
                          </button>
                        </LockForm>
                      )}
                    </div>
                  )}
                </CardBody>
              </Card>
            ),
          )}

          <Card>
            <CardHeader
              title="Status"
              icon={<Clock />}
              action={<Badge tone={st.tone}>{st.label}</Badge>}
            />
            <CardBody className="space-y-4">
              {notYet && ["PLANNED", "CONFIRMED"].includes(p.status) && (
                <p className="rounded-lg bg-canvas px-3 py-2 text-sm text-ink-soft">
                  Started and completed can be recorded from {formatLongDay(p.officialStart)}.
                  {manage && " Until then it can be confirmed, moved, postponed or cancelled."}
                </p>
              )}
              {(allowed.length > 0 || canCancel || canPostpone) && (
                <div>
                  <p className="mb-2 text-sm font-medium text-muted">
                    Change status
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {allowed.map((to) =>
                      activationClashes.length > 0 &&
                      (to === "PLANNED" || to === "CONFIRMED") ? (
                        <ActivateProgrammeForm
                          key={to}
                          programmeId={p.id}
                          to={to}
                          label={`Mark ${PROGRAMME_STATUS[to].label.toLowerCase()}`}
                          clashes={activationClashes}
                        />
                      ) : (
                        <QuickActionForm key={to} action={changeProgrammeStatus}>
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="to" value={to} />
                          <input type="hidden" name="note" value="" />
                          <button
                            type="submit"
                            className={buttonClass(
                              to === "COMPLETED" || to === "ONGOING"
                                ? "primary"
                                : "secondary",
                              "sm",
                            )}
                          >
                            {`Mark ${PROGRAMME_STATUS[to].label.toLowerCase()}`}
                          </button>
                        </QuickActionForm>
                      ),
                    )}
                    {canPostpone && (
                      <PostponeProgrammeForm programmeId={p.id} />
                    )}
                    {canCancel && (
                      <CancelProgrammeForm
                        programmeId={p.id}
                        needsApproval={isProtected(p.status) && !approver}
                      />
                    )}
                  </div>
                </div>
              )}
              {canExtend && (
                <div>
                  <p className="mb-2 text-sm font-medium text-muted">
                    Running over? Official end stays {formatTime(p.officialEnd)}
                    ; the expected end is used for travel checks.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {[15, 30, 45, 60].map((m) => (
                      <QuickActionForm key={m} action={extendProgramme}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="minutes" value={m} />
                        <input type="hidden" name="end" value={shownEnd} />
                        <button
                          type="submit"
                          className={buttonClass("secondary", "sm")}
                        >
                          +{m} min
                        </button>
                      </QuickActionForm>
                    ))}
                    <QuickActionForm
                      action={extendProgramme}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="end" value={shownEnd} />
                      <label htmlFor="custom-minutes" className="sr-only">
                        Custom minutes
                      </label>
                      <input
                        id="custom-minutes"
                        name="minutes"
                        type="number"
                        min={5}
                        max={600}
                        step={5}
                        placeholder="Min"
                        className="h-9 w-20 rounded-lg border border-line-strong px-2"
                      />
                      <button
                        type="submit"
                        className={buttonClass("secondary", "sm")}
                      >
                        Add
                      </button>
                    </QuickActionForm>
                    {extended && manage && (
                      <LockForm action={clearExtension}>
                        <input type="hidden" name="id" value={p.id} />
                        <button
                          type="submit"
                          className={buttonClass("ghost", "sm")}
                        >
                          Reset to official end
                        </button>
                      </LockForm>
                    )}
                  </div>
                  {extended && p.expectedEnd && (
                    <p className="mt-2 text-sm font-semibold text-brand-700">
                      Expected to end at {formatTime(p.expectedEnd)} (
                      {formatDuration(
                        minutesBetween(p.officialEnd, p.expectedEnd),
                      )}{" "}
                      late)
                    </p>
                  )}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Travel"
              icon={<MapPinned />}
              description="Journeys to and from this programme"
            />
            <CardBody className="space-y-3">
              <TravelLink
                label="Arriving"
                journeys={journeysIn}
                gapText={gapIn ? gapSummary(gapIn) : null}
                planHref={
                  gapIn &&
                  !gapIn.journeyId &&
                  gapIn.travelMinutes !== 0 &&
                  manage
                    ? `/travel/new?from=${gapIn.fromId}&to=${p.id}`
                    : null
                }
              />
              <TravelLink
                label="Leaving"
                journeys={journeysOut}
                gapText={gapOut ? gapSummary(gapOut) : null}
                planHref={
                  gapOut &&
                  !gapOut.journeyId &&
                  gapOut.travelMinutes !== 0 &&
                  manage
                    ? `/travel/new?from=${p.id}&to=${gapOut.toId}`
                    : null
                }
              />
            </CardBody>
          </Card>

          {(p.attachments.length > 0 || manage) && (
            <Card>
              <CardHeader
                title="Attachments"
                icon={<Paperclip />}
                description="Notices, letters, photos and PDFs for this programme"
              />
              <CardBody className="space-y-4">
                {p.attachments.length === 0 ? (
                  <p className="text-sm text-muted">Nothing attached yet.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {p.attachments.map((a) => (
                      <li key={a.id} className="flex items-center gap-3 py-2">
                        {a.contentType.startsWith("image/") ? (
                          <ImageIcon
                            className="size-5 shrink-0 text-muted"
                            aria-hidden="true"
                          />
                        ) : (
                          <FileText
                            className="size-5 shrink-0 text-muted"
                            aria-hidden="true"
                          />
                        )}
                        <a
                          href={`/api/attachments/${a.id}`}
                          target="_blank"
                          rel="noopener"
                          className="min-w-0 flex-1 break-words text-sm font-semibold text-brand-700 hover:underline"
                        >
                          {a.fileName}
                          <span className="block text-xs font-normal text-muted">
                            {a.contentType === "application/pdf"
                              ? "PDF"
                              : "Photo"}{" "}
                            · {formatBytes(a.sizeBytes)} ·{" "}
                            {formatDateTime(a.createdAt)}
                          </span>
                        </a>
                        {manage && (
                          <LockForm action={deleteProgrammeAttachment}>
                            <input type="hidden" name="id" value={a.id} />
                            <ConfirmSubmit
                              message={`Remove “${a.fileName}”?`}
                              variant="secondary"
                            >
                              Remove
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
                title="Tasks"
                action={
                  manage && (
                    <Link
                      href={`/tasks/new?programme=${p.id}`}
                      className="text-sm font-semibold text-brand-700 hover:underline"
                    >
                      + Add task
                    </Link>
                  )
                }
              />
              <CardBody>
                {p.tasks.length === 0 ? (
                  <p className="text-sm text-muted">
                    No tasks for this programme.
                  </p>
                ) : (
                  <ul className="divide-y divide-line">
                    {p.tasks.map((t) => (
                      <li
                        key={t.id}
                        className="flex items-center justify-between gap-2 py-2 text-sm"
                      >
                        <span
                          className={
                            t.status === "DONE"
                              ? "text-muted line-through"
                              : "font-medium"
                          }
                        >
                          {t.title}
                        </span>
                        <Badge tone={TASK_STATUS[t.status].tone}>
                          {TASK_STATUS[t.status].label}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}

          {manage && p.expenses.length > 0 && (
            <Card>
              <CardHeader
                title="Expenses"
                description={formatPaise(
                  p.expenses.reduce((s, e) => s + e.amountPaise, 0),
                )}
              />
              <CardBody>
                <ul className="divide-y divide-line text-sm">
                  {p.expenses.map((e) => (
                    <li key={e.id} className="flex justify-between py-2">
                      <span>{e.description}</span>
                      <span className="font-semibold tabular-nums">
                        {formatPaise(e.amountPaise)}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Details" icon={<MapPin />} />
            <CardBody>
              <dl>
                <Detail label="Executive">{p.executive.name}</Detail>
                <Detail label="PAs">
                  {p.executive.pas.length === 0 ? (
                    "None assigned"
                  ) : (
                    <ul className="space-y-2">
                      {p.executive.pas.map((a) => {
                        const c = paContacts.get(a.user.id) ?? NO_CONTACT;
                        return (
                          <li key={a.id} className="flex items-center gap-3">
                            <Avatar
                              userId={a.user.id}
                              name={a.user.name}
                              photoVersion={c.photoVersion}
                              size="sm"
                            />
                            <span className="min-w-0 flex-1 truncate">
                              {a.user.name}
                              {a.role === "PRIMARY" && (
                                <span className="font-normal text-muted">
                                  {" "}
                                  (primary)
                                </span>
                              )}
                            </span>
                            {c.phone && (
                              <a
                                href={`tel:${c.phone.replace(/\s/g, "")}`}
                                className={buttonClass("secondary", "sm")}
                                aria-label={`Call ${a.user.name}`}
                              >
                                <Phone className="size-4" aria-hidden="true" />{" "}
                                Call
                              </a>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Detail>
                <Detail label="Venue">
                  {p.venue ? (
                    <>
                      {p.venue.name}
                      {p.venue.address && (
                        <span className="block text-sm font-normal text-muted">
                          {p.venue.address}
                        </span>
                      )}
                      {map && (
                        <a
                          href={map}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-block text-sm font-semibold text-brand-700 hover:underline"
                        >
                          Open in Google Maps
                        </a>
                      )}
                    </>
                  ) : (
                    <span className="text-warning-600">No venue yet</span>
                  )}
                </Detail>
                <Detail label="Official time">
                  {formatTime(p.officialStart)} – {formatTime(p.officialEnd)} (
                  {formatDuration(
                    minutesBetween(p.officialStart, p.officialEnd),
                  )}
                  )
                </Detail>
                {contacts.length > 0 && (
                  <Detail label="People to contact">
                    <ContactList contacts={contacts} />
                  </Detail>
                )}
                {p.description && (
                  <Detail label="Description">
                    <span className="whitespace-pre-line font-normal">
                      {p.description}
                    </span>
                  </Detail>
                )}
                {p.notes && (
                  <Detail label="Notes">
                    <span className="whitespace-pre-line font-normal">
                      {p.notes}
                    </span>
                  </Detail>
                )}
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="History" icon={<History />} />
            <CardBody>
              <ol className="space-y-3 border-l border-line pl-4">
                {p.statusEvents.map((e) => (
                  <li key={e.id} className="relative text-sm">
                    <span
                      className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-brand-600"
                      aria-hidden="true"
                    />
                    <p className="font-semibold">
                      {e.fromStatus && e.fromStatus !== e.toStatus
                        ? `${PROGRAMME_STATUS[e.fromStatus].label} → ${PROGRAMME_STATUS[e.toStatus].label}`
                        : (e.note ?? PROGRAMME_STATUS[e.toStatus].label)}
                    </p>
                    {e.fromStatus && e.fromStatus !== e.toStatus && e.note && (
                      <p className="text-muted">{e.note}</p>
                    )}
                    <p className="text-xs text-muted">
                      {formatDateTime(e.createdAt)}
                      {e.actor ? ` · ${e.actor.name}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>

          {canDelete && (
            <LockForm action={deleteProgramme} className="flex justify-end">
              <input type="hidden" name="id" value={p.id} />
              <ConfirmSubmit message="Delete this programme permanently? Prefer 'Cancel programme' to keep the record.">
                Delete programme
              </ConfirmSubmit>
            </LockForm>
          )}
        </div>
      </div>
    </>
  );
}

function gapSummary(g: {
  status: string;
  availableMinutes: number;
  travelMinutes: number | null;
  breakMinutes: number;
  leaveBy: Date | null;
}) {
  const tea = g.breakMinutes ? ` · tea break ${formatDuration(g.breakMinutes)}` : "";
  if (g.travelMinutes === null)
    return `${formatDuration(Math.max(0, g.availableMinutes))} between programmes, travel not planned${tea}`;
  if (g.travelMinutes === 0) return `Same venue as the other programme${tea}`;
  return `Travel ${formatDuration(g.travelMinutes)}${tea} · ${g.availableMinutes >= 0 ? `${formatDuration(g.availableMinutes)} free` : "overlap"}${g.leaveBy && g.travelMinutes ? ` · leave by ${formatTime(g.leaveBy)}` : ""}`;
}

function TravelLink({
  label,
  journeys,
  gapText,
  planHref,
}: {
  label: string;
  journeys: {
    id: string;
    origin: string;
    destination: string;
    plannedDeparture: Date;
    status: keyof typeof JOURNEY_STATUS;
  }[];
  gapText: string | null;
  planHref: string | null;
}) {
  return (
    <div className="rounded-lg border border-line p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
        {label}
      </p>
      {journeys.length > 0 ? (
        journeys.map((j) => (
          <Link
            key={j.id}
            href={`/travel/${j.id}`}
            className="mt-1 flex items-center justify-between gap-2 hover:underline"
          >
            <span className="text-sm font-semibold">
              {j.origin} → {j.destination} · {formatTime(j.plannedDeparture)}
            </span>
            <Badge tone={JOURNEY_STATUS[j.status].tone}>
              {JOURNEY_STATUS[j.status].label}
            </Badge>
          </Link>
        ))
      ) : (
        <p className="mt-1 text-sm text-muted">
          {gapText ?? "No connected programme that day."}
        </p>
      )}
      {journeys.length > 0 && gapText && (
        <p className="mt-1 text-xs text-muted">{gapText}</p>
      )}
      {planHref && (
        <Link
          href={planHref}
          className="mt-1 inline-block text-sm font-semibold text-brand-700 hover:underline"
        >
          Plan travel
        </Link>
      )}
    </div>
  );
}
