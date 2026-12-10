import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, History, MapPin, MapPinned, Pencil, Phone } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, Detail, PageHeader, buttonClass } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { IssueList } from "@/components/day-timeline";
import { canManage, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { EXECUTIVE_TRANSITIONS, JOURNEY_STATUS, PROGRAMME_STATUS, PROGRAMME_TRANSITIONS, TASK_STATUS, formatPaise, mapsUrl } from "@/lib/labels";
import { formatDateTime, formatDuration, formatLongDay, formatTime, istDateKey, minutesBetween } from "@/lib/time";
import { getDayPlan } from "@/server/day-plan";
import { changeProgrammeStatus, clearExtension, deleteProgramme, extendProgramme } from "../actions";

export const metadata: Metadata = { title: "Programme" };

export default async function ProgrammePage({ params }: PageProps<"/programmes/[id]">) {
  const user = await requireUser();
  const manage = canManage(user);
  const { id } = await params;
  const p = await prisma.programme
    .findUnique({
      where: { id },
      include: {
        venue: true,
        executive: { include: { pas: { include: { user: { select: { name: true } } }, orderBy: { role: "asc" } } } },
        statusEvents: { include: { actor: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 30 },
        tasks: { orderBy: { dueAt: "asc" } },
        expenses: { orderBy: { spentOn: "desc" } },
      },
    })
    .catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!p || (visible && !visible.includes(p.executiveId))) notFound();

  const plan = await getDayPlan(p.executive, istDateKey(p.officialStart));
  const issues = plan.analysis.issues.filter((i) => i.programmeIds.includes(p.id));
  const journeysIn = plan.journeys.filter((j) => j.toProgrammeId === p.id);
  const journeysOut = plan.journeys.filter((j) => j.fromProgrammeId === p.id);
  const gapIn = plan.analysis.gaps.find((g) => g.toId === p.id);
  const gapOut = plan.analysis.gaps.find((g) => g.fromId === p.id);

  const st = PROGRAMME_STATUS[p.status];
  const allowed = PROGRAMME_TRANSITIONS[p.status].filter((s) => manage || EXECUTIVE_TRANSITIONS.includes(s));
  const extended = p.expectedEnd && p.expectedEnd > p.officialEnd;
  const canExtend = p.status !== "COMPLETED" && p.status !== "CANCELLED" && p.status !== "POSTPONED";
  const map = p.venue ? mapsUrl(p.venue) : null;

  return (
    <>
      <PageHeader
        title={p.title}
        description={`${formatLongDay(p.officialStart)} · ${formatTime(p.officialStart)}–${formatTime(p.officialEnd)}`}
        back={{ href: "/programmes", label: "Programmes" }}
        actions={
          manage && (
            <ButtonLink href={`/programmes/${p.id}/edit`} variant="secondary">
              <Pencil className="size-4" aria-hidden="true" /> Edit
            </ButtonLink>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {issues.length > 0 && <IssueList issues={issues} />}

          <Card>
            <CardHeader title="Status" icon={<Clock />} action={<Badge tone={st.tone}>{st.label}</Badge>} />
            <CardBody className="space-y-4">
              {allowed.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-medium text-muted">Change status</p>
                  <div className="flex flex-wrap gap-2">
                    {allowed.map((to) => (
                      <form key={to} action={changeProgrammeStatus}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="to" value={to} />
                        <input type="hidden" name="note" value="" />
                        <button type="submit" className={buttonClass(to === "CANCELLED" ? "danger" : to === "COMPLETED" || to === "ONGOING" ? "primary" : "secondary", "sm")}>
                          {to === "CANCELLED" ? "Cancel programme" : `Mark ${PROGRAMME_STATUS[to].label.toLowerCase()}`}
                        </button>
                      </form>
                    ))}
                  </div>
                </div>
              )}
              {canExtend && (
                <div>
                  <p className="mb-2 text-sm font-medium text-muted">
                    Running over? Official end stays {formatTime(p.officialEnd)}; the expected end is used for travel checks.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {[15, 30, 45, 60].map((m) => (
                      <form key={m} action={extendProgramme}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="minutes" value={m} />
                        <button type="submit" className={buttonClass("secondary", "sm")}>
                          +{m} min
                        </button>
                      </form>
                    ))}
                    <form action={extendProgramme} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <label htmlFor="custom-minutes" className="sr-only">
                        Custom minutes
                      </label>
                      <input id="custom-minutes" name="minutes" type="number" min={5} max={600} step={5} placeholder="Min" className="h-9 w-20 rounded-lg border border-line-strong px-2" />
                      <button type="submit" className={buttonClass("secondary", "sm")}>
                        Add
                      </button>
                    </form>
                    {extended && manage && (
                      <form action={clearExtension}>
                        <input type="hidden" name="id" value={p.id} />
                        <button type="submit" className={buttonClass("ghost", "sm")}>
                          Reset to official end
                        </button>
                      </form>
                    )}
                  </div>
                  {extended && p.expectedEnd && (
                    <p className="mt-2 text-sm font-semibold text-brand-700">
                      Expected to end at {formatTime(p.expectedEnd)} ({formatDuration(minutesBetween(p.officialEnd, p.expectedEnd))} late)
                    </p>
                  )}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Travel" icon={<MapPinned />} description="Journeys to and from this programme" />
            <CardBody className="space-y-3">
              <TravelLink label="Arriving" journeys={journeysIn} gapText={gapIn ? gapSummary(gapIn) : null} planHref={gapIn && !gapIn.journeyId && gapIn.travelMinutes !== 0 && manage ? `/travel/new?from=${gapIn.fromId}&to=${p.id}` : null} />
              <TravelLink label="Leaving" journeys={journeysOut} gapText={gapOut ? gapSummary(gapOut) : null} planHref={gapOut && !gapOut.journeyId && gapOut.travelMinutes !== 0 && manage ? `/travel/new?from=${p.id}&to=${gapOut.toId}` : null} />
            </CardBody>
          </Card>

          {(p.tasks.length > 0 || manage) && (
            <Card>
              <CardHeader
                title="Tasks"
                action={
                  manage && (
                    <Link href={`/tasks/new?programme=${p.id}`} className="text-sm font-semibold text-brand-700 hover:underline">
                      + Add task
                    </Link>
                  )
                }
              />
              <CardBody>
                {p.tasks.length === 0 ? (
                  <p className="text-sm text-muted">No tasks for this programme.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {p.tasks.map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <span className={t.status === "DONE" ? "text-muted line-through" : "font-medium"}>{t.title}</span>
                        <Badge tone={TASK_STATUS[t.status].tone}>{TASK_STATUS[t.status].label}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}

          {manage && p.expenses.length > 0 && (
            <Card>
              <CardHeader title="Expenses" description={formatPaise(p.expenses.reduce((s, e) => s + e.amountPaise, 0))} />
              <CardBody>
                <ul className="divide-y divide-line text-sm">
                  {p.expenses.map((e) => (
                    <li key={e.id} className="flex justify-between py-2">
                      <span>{e.description}</span>
                      <span className="font-semibold tabular-nums">{formatPaise(e.amountPaise)}</span>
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
                  {p.executive.pas.length === 0
                    ? "None assigned"
                    : p.executive.pas.map((a) => `${a.user.name}${a.role === "PRIMARY" ? " (primary)" : ""}`).join(", ")}
                </Detail>
                <Detail label="Venue">
                  {p.venue ? (
                    <>
                      {p.venue.name}
                      {p.venue.address && <span className="block text-sm font-normal text-muted">{p.venue.address}</span>}
                      {map && (
                        <a href={map} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm font-semibold text-brand-700 hover:underline">
                          Open in Google Maps
                        </a>
                      )}
                    </>
                  ) : (
                    <span className="text-warning-600">No venue yet</span>
                  )}
                </Detail>
                <Detail label="Official time">
                  {formatTime(p.officialStart)} – {formatTime(p.officialEnd)} ({formatDuration(minutesBetween(p.officialStart, p.officialEnd))})
                </Detail>
                {p.organiserName && <Detail label="Organiser">{p.organiserName}</Detail>}
                {p.organiserPhone && (
                  <Detail label="Organiser phone">
                    <a href={`tel:${p.organiserPhone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                      <Phone className="size-4" aria-hidden="true" /> {p.organiserPhone}
                    </a>
                  </Detail>
                )}
                {p.description && <Detail label="Description"><span className="whitespace-pre-line font-normal">{p.description}</span></Detail>}
                {p.notes && <Detail label="Notes"><span className="whitespace-pre-line font-normal">{p.notes}</span></Detail>}
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="History" icon={<History />} />
            <CardBody>
              <ol className="space-y-3 border-l border-line pl-4">
                {p.statusEvents.map((e) => (
                  <li key={e.id} className="relative text-sm">
                    <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-brand-600" aria-hidden="true" />
                    <p className="font-semibold">
                      {e.fromStatus && e.fromStatus !== e.toStatus ? `${PROGRAMME_STATUS[e.fromStatus].label} → ${PROGRAMME_STATUS[e.toStatus].label}` : e.note ?? PROGRAMME_STATUS[e.toStatus].label}
                    </p>
                    {e.fromStatus && e.fromStatus !== e.toStatus && e.note && <p className="text-muted">{e.note}</p>}
                    <p className="text-xs text-muted">
                      {formatDateTime(e.createdAt)}
                      {e.actor ? ` · ${e.actor.name}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>

          {manage && (
            <form action={deleteProgramme} className="flex justify-end">
              <input type="hidden" name="id" value={p.id} />
              <ConfirmSubmit message="Delete this programme permanently? Prefer 'Cancel programme' to keep the record.">Delete programme</ConfirmSubmit>
            </form>
          )}
        </div>
      </div>
    </>
  );
}

function gapSummary(g: { status: string; availableMinutes: number; travelMinutes: number | null; latestDeparture: Date | null }) {
  if (g.travelMinutes === null) return `${formatDuration(Math.max(0, g.availableMinutes))} between programmes, travel not planned`;
  if (g.travelMinutes === 0) return "Same venue as the other programme";
  return `Travel ${formatDuration(g.travelMinutes)} · ${g.availableMinutes >= 0 ? `${formatDuration(g.availableMinutes)} free` : "overlap"}${g.latestDeparture ? ` · leave by ${formatTime(g.latestDeparture)}` : ""}`;
}

function TravelLink({
  label,
  journeys,
  gapText,
  planHref,
}: {
  label: string;
  journeys: { id: string; origin: string; destination: string; plannedDeparture: Date; status: keyof typeof JOURNEY_STATUS }[];
  gapText: string | null;
  planHref: string | null;
}) {
  return (
    <div className="rounded-lg border border-line p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      {journeys.length > 0 ? (
        journeys.map((j) => (
          <Link key={j.id} href={`/travel/${j.id}`} className="mt-1 flex items-center justify-between gap-2 hover:underline">
            <span className="text-sm font-semibold">
              {j.origin} → {j.destination} · {formatTime(j.plannedDeparture)}
            </span>
            <Badge tone={JOURNEY_STATUS[j.status].tone}>{JOURNEY_STATUS[j.status].label}</Badge>
          </Link>
        ))
      ) : (
        <p className="mt-1 text-sm text-muted">{gapText ?? "No connected programme that day."}</p>
      )}
      {journeys.length > 0 && gapText && <p className="mt-1 text-xs text-muted">{gapText}</p>}
      {planHref && (
        <Link href={planHref} className="mt-1 inline-block text-sm font-semibold text-brand-700 hover:underline">
          Plan travel
        </Link>
      )}
    </div>
  );
}
