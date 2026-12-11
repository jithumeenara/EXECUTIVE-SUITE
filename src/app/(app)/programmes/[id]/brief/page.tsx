import type { Metadata } from "next";
import { ChangeList } from "@/components/change-list";
import { notFound } from "next/navigation";
import { History } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, Detail, PageHeader } from "@/components/ui";
import { IssueList } from "@/components/day-timeline";
import { PrintButton } from "@/components/print-button";
import { RestrictedMark } from "@/components/restricted-mark";
import { canManage, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { segmentPhone } from "@/lib/field-crypto";
import { PICKUP_STATUS, PROGRAMME_STATUS, TASK_STATUS, TRAVEL_MODE } from "@/lib/labels";
import { formatDuration, formatLongDay, formatTime, istDateKey } from "@/lib/time";
import { changeLog } from "@/server/change-log";
import { getDayPlan } from "@/server/day-plan";
import { NO_CONTACT, staffContacts } from "@/server/staff";
import { contactsFor } from "@/server/programme-contacts";
import { ContactList } from "@/components/contact-list";

export const metadata: Metadata = { title: "Programme brief" };

type PlanJourney = Awaited<ReturnType<typeof getDayPlan>>["journeys"][number];

function Legs({ journeys }: { journeys: PlanJourney[] }) {
  const legs = journeys.flatMap((j) => j.segments);
  if (legs.length === 0) return <span className="font-normal text-muted">Not planned</span>;
  return (
    <ul className="space-y-1.5 font-normal">
      {legs.map((s) => (
        <li key={s.id}>
          <span className="tabular-nums">
            {formatTime(s.departAt)}–{formatTime(s.arriveAt)}
          </span>{" "}
          <span className="font-semibold">{TRAVEL_MODE[s.mode]}</span>: {s.fromPlace} → {s.toPlace}
          {s.reference ? ` · ${s.reference}` : ""}
          {(s.driverName || s.vehicleNumber || s.pickupPoint) && (
            <span className="block text-muted">
              {[s.driverName && `Driver ${s.driverName}${segmentPhone(s) ? ` (${segmentPhone(s)})` : ""}`, s.vehicleNumber, s.pickupPoint && `pickup: ${s.pickupPoint}`].filter(Boolean).join(" · ")}
              {s.pickupStatus !== "NOT_NEEDED" && ` · ${PICKUP_STATUS[s.pickupStatus].label}`}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** One-page brief for a programme: when, where, who to call, how to get there and back. Printable. */
export default async function ProgrammeBriefPage({ params }: PageProps<"/programmes/[id]/brief">) {
  const user = await requireUser();
  const manage = canManage(user);
  const { id } = await params;
  const p = await prisma.programme
    .findUnique({
      where: { id },
      include: {
        venue: true,
        executive: { include: { pas: { include: { user: { select: { id: true, name: true } } }, orderBy: { role: "asc" } } } },
        tasks: { where: { status: { not: "DONE" } }, orderBy: { dueAt: "asc" } },
        attachments: { orderBy: { createdAt: "asc" }, select: { id: true, fileName: true } },
      },
    })
    .catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!p || (visible && !visible.includes(p.executiveId))) notFound();
  const contacts = (await contactsFor([p.id])).get(p.id) ?? [];

  const plan = await getDayPlan(p.executive, istDateKey(p.officialStart));
  const issues = plan.analysis.issues.filter((i) => i.programmeIds.includes(p.id));
  const journeysIn = plan.journeys.filter((j) => j.toProgrammeId === p.id);
  const journeysOut = plan.journeys.filter((j) => j.fromProgrammeId === p.id);
  const gapOut = plan.analysis.gaps.find((g) => g.fromId === p.id);
  const next = gapOut ? plan.programmes.find((x) => x.id === gapOut.toId) : undefined;
  const forecast = plan.analysis.forecast[p.id];
  const late = forecast && forecast.lateMinutes > 0 && ["DRAFT", "PLANNED", "CONFIRMED", "EN_ROUTE"].includes(p.status) ? forecast : null;
  const paContacts = await staffContacts(p.executive.pas.map((a) => a.user.id));
  // The change log comes from the audit log: office staff only.
  const changes = manage ? await changeLog({ programmeIds: [p.id], journeyIds: [...journeysIn, ...journeysOut].map((j) => j.id) }, 15) : [];
  const now = new Date();
  const st = PROGRAMME_STATUS[p.status];

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={`Brief: ${p.title}`}
        description={`${p.executive.name} · ${formatLongDay(p.officialStart)}`}
        back={{ href: `/programmes/${p.id}`, label: "Programme" }}
        actions={<PrintButton />}
      />
      <RestrictedMark name={user.name} at={now} />

      <div className="space-y-5">
        {issues.length > 0 && <IssueList issues={issues} expanded />}
        <Card className="print:break-inside-avoid">
          <CardHeader title="At a glance" action={<Badge tone={st.tone}>{st.label}</Badge>} />
          <CardBody>
            <dl>
              <Detail label="When">
                {formatLongDay(p.officialStart)}, {formatTime(p.officialStart)}–{formatTime(p.officialEnd)} (official)
                {late && (
                  <span className="block font-normal text-warning-600">
                    Expected to start about {formatTime(late.start)}, {formatDuration(late.lateMinutes)} late
                  </span>
                )}
                {p.expectedEnd && p.expectedEnd > p.officialEnd && <span className="block font-normal text-warning-600">Expected to end {formatTime(p.expectedEnd)}</span>}
              </Detail>
              <Detail label="Where">
                {p.venue ? (
                  <>
                    {p.venue.name}
                    {p.venue.address && <span className="block font-normal text-muted">{p.venue.address}</span>}
                  </>
                ) : (
                  "No venue entered"
                )}
              </Detail>
              {contacts.length > 0 && (
                <Detail label="People to contact">
                  <ContactList contacts={contacts} />
                </Detail>
              )}
              <Detail label="Office contacts">
                {p.executive.pas.length === 0 ? (
                  "None assigned"
                ) : (
                  <ul className="space-y-0.5">
                    {p.executive.pas.map((a) => {
                      const c = paContacts.get(a.user.id) ?? NO_CONTACT;
                      return (
                        <li key={a.id}>
                          {a.user.name}
                          {a.role === "PRIMARY" && <span className="font-normal text-muted"> (primary PA)</span>}
                          {c.phone && <span className="font-normal">, {c.phone}</span>}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Detail>
            </dl>
          </CardBody>
        </Card>

        {(p.description || p.notes) && (
          <Card className="print:break-inside-avoid">
            <CardHeader title="About the programme" />
            <CardBody>
              <dl>
                {p.description && (
                  <Detail label="Description">
                    <span className="whitespace-pre-line font-normal">{p.description}</span>
                  </Detail>
                )}
                {p.notes && (
                  <Detail label="Notes">
                    <span className="whitespace-pre-line font-normal">{p.notes}</span>
                  </Detail>
                )}
              </dl>
            </CardBody>
          </Card>
        )}

        <Card className="print:break-inside-avoid">
          <CardHeader title="Travel" />
          <CardBody>
            <dl>
              <Detail label="Getting there">
                <Legs journeys={journeysIn} />
              </Detail>
              <Detail label="Afterwards">
                <Legs journeys={journeysOut} />
                {next && (
                  <span className="mt-1 block font-normal">
                    Next: {next.title} at {formatTime(next.officialStart)}
                    {gapOut?.status === "conflict"
                      ? ". Clash: not enough time to get there."
                      : gapOut?.leaveBy && gapOut.travelMinutes
                        ? `. Leave by ${formatTime(gapOut.leaveBy)}.`
                        : "."}
                  </span>
                )}
              </Detail>
            </dl>
          </CardBody>
        </Card>

        {((manage && p.tasks.length > 0) || p.attachments.length > 0) && (
          <Card className="print:break-inside-avoid">
            <CardHeader title="Papers and open tasks" />
            <CardBody>
              <dl>
                {p.attachments.length > 0 && (
                  <Detail label="Papers">
                    <ul className="font-normal">
                      {p.attachments.map((a) => (
                        <li key={a.id}>{a.fileName}</li>
                      ))}
                    </ul>
                  </Detail>
                )}
                {manage && p.tasks.length > 0 && (
                  <Detail label="Open tasks">
                    <ul className="font-normal">
                      {p.tasks.map((t) => (
                        <li key={t.id}>
                          {t.title} <span className="text-muted">({TASK_STATUS[t.status].label})</span>
                        </li>
                      ))}
                    </ul>
                  </Detail>
                )}
              </dl>
            </CardBody>
          </Card>
        )}

        {changes.length > 0 && (
          <Card className="print:break-inside-avoid">
            <CardHeader title="Latest changes" icon={<History />} description="Newest first. A printed brief is out of date if something changed after the time above." />
            <CardBody>
              <ChangeList entries={changes} show={10} />
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}
