import type { Metadata } from "next";
import { ChangeList } from "@/components/change-list";
import { notFound } from "next/navigation";
import { History } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, Detail, PageHeader } from "@/components/ui";
import { IssueSheet } from "@/components/day-timeline";
import { PrintButton } from "@/components/print-button";
import { RestrictedMark } from "@/components/restricted-mark";
import { canManage, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { segmentPhone } from "@/lib/field-crypto";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { fmt } from "@/i18n";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { getDictionary, getLocale } from "@/i18n/server";
import { longDay } from "@/i18n/dates";
import { formatDuration, formatTime, istDateKey } from "@/lib/time";
import { changeLog } from "@/server/change-log";
import { getDayPlan } from "@/server/day-plan";
import { NO_CONTACT, staffContacts } from "@/server/staff";
import { contactsFor } from "@/server/programme-contacts";
import { ContactList } from "@/components/contact-list";
import { pageViewer, seesProgramme } from "@/server/programme-privacy";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).programmes.brief.title };
}

type PlanJourney = Awaited<ReturnType<typeof getDayPlan>>["journeys"][number];

function Legs({ journeys, dict }: { journeys: PlanJourney[]; dict: Dictionary }) {
  const t = dict.programmes.brief;
  const legs = journeys.flatMap((j) => j.segments);
  if (legs.length === 0) return <span className="font-normal text-muted">{t.notPlanned}</span>;
  return (
    <ul className="space-y-1.5 font-normal">
      {legs.map((s) => (
        <li key={s.id}>
          <span className="tabular-nums">
            {formatTime(s.departAt)}–{formatTime(s.arriveAt)}
          </span>{" "}
          <span className="font-semibold">{dict.travel.mode[s.mode]}</span>: {s.fromPlace} → {s.toPlace}
          {s.reference ? ` · ${s.reference}` : ""}
          {(s.driverName || s.vehicleNumber || s.pickupPoint) && (
            <span className="block text-muted">
              {[s.driverName && `${fmt(t.driver, { name: s.driverName })}${segmentPhone(s) ? ` (${segmentPhone(s)})` : ""}`, s.vehicleNumber, s.pickupPoint && fmt(t.pickupAt, { point: s.pickupPoint })].filter(Boolean).join(" · ")}
              {s.pickupStatus !== "NOT_NEEDED" && ` · ${dict.travel.pickupStatus[s.pickupStatus]}`}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** One-page brief for a programme: when, where, who to call, how to get there and back. Printable. */
export default async function ProgrammeBriefPage({ params }: PageProps<"/programmes/[id]/brief">) {
  const [user, dict, locale] = await Promise.all([requireUser(), getDictionary(), getLocale()]);
  const t = dict.programmes.brief;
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
  if (!(await seesProgramme(user, p.id))) notFound();
  const contacts = (await contactsFor([p.id])).get(p.id) ?? [];

  const plan = await getDayPlan(p.executive, istDateKey(p.officialStart), await pageViewer(user));
  const issues = plan.analysis.issues.filter((i) => i.programmeIds.includes(p.id));
  const journeysIn = plan.journeys.filter((j) => j.toProgrammeId === p.id);
  const journeysOut = plan.journeys.filter((j) => j.fromProgrammeId === p.id);
  const gapOut = plan.analysis.gaps.find((g) => g.fromId === p.id);
  const next = gapOut ? plan.programmes.find((x) => x.id === gapOut.toId) : undefined;
  const forecast = plan.analysis.forecast[p.id];
  const late = forecast && forecast.lateMinutes > 0 && ["DRAFT", "PLANNED", "CONFIRMED", "EN_ROUTE"].includes(p.status) ? forecast : null;
  const paContacts = await staffContacts(p.executive.pas.map((a) => a.user.id));
  // The change log comes from the audit log: office staff only.
  const changes = manage ? await changeLog({ programmeIds: [p.id], journeyIds: [...journeysIn, ...journeysOut].map((j) => j.id) }, user.role, 15) : [];
  const now = new Date();
  const st = PROGRAMME_STATUS[p.status];

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={fmt(t.heading, { title: p.title })}
        description={`${p.executive.name} · ${longDay(p.officialStart, locale)}`}
        back={{ href: `/programmes/${p.id}`, label: t.back }}
        actions={<PrintButton />}
      />
      <RestrictedMark name={user.name} at={now} />

      <div className="space-y-5">
        {issues.length > 0 && <IssueSheet issues={issues} />}
        <Card className="print:break-inside-avoid">
          <CardHeader title={t.glance} action={<Badge tone={st.tone}>{dict.status[p.status]}</Badge>} />
          <CardBody>
            <dl>
              <Detail label={t.when}>
                {longDay(p.officialStart, locale)}, {formatTime(p.officialStart)}–{formatTime(p.officialEnd)} {t.official}
                {late && (
                  <span className="block font-normal text-warning-600">
                    {fmt(t.lateStart, { time: formatTime(late.start), late: formatDuration(late.lateMinutes) })}
                  </span>
                )}
                {p.expectedEnd && p.expectedEnd > p.officialEnd && <span className="block font-normal text-warning-600">{fmt(t.expectedEnd, { time: formatTime(p.expectedEnd) })}</span>}
              </Detail>
              <Detail label={t.where}>
                {p.venue ? (
                  <>
                    {p.venue.name}
                    {p.venue.address && <span className="block font-normal text-muted">{p.venue.address}</span>}
                  </>
                ) : (
                  t.noVenue
                )}
              </Detail>
              {contacts.length > 0 && (
                <Detail label={t.contacts}>
                  <ContactList contacts={contacts} />
                </Detail>
              )}
              <Detail label={t.office}>
                {p.executive.pas.length === 0 ? (
                  t.noneAssigned
                ) : (
                  <ul className="space-y-0.5">
                    {p.executive.pas.map((a) => {
                      const c = paContacts.get(a.user.id) ?? NO_CONTACT;
                      return (
                        <li key={a.id}>
                          {a.user.name}
                          {a.role === "PRIMARY" && <span className="font-normal text-muted">{t.primaryPa}</span>}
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
            <CardHeader title={t.about} />
            <CardBody>
              <dl>
                {p.description && (
                  <Detail label={t.description}>
                    <span className="whitespace-pre-line font-normal">{p.description}</span>
                  </Detail>
                )}
                {p.notes && (
                  <Detail label={t.notes}>
                    <span className="whitespace-pre-line font-normal">{p.notes}</span>
                  </Detail>
                )}
              </dl>
            </CardBody>
          </Card>
        )}

        <Card className="print:break-inside-avoid">
          <CardHeader title={t.travel} />
          <CardBody>
            <dl>
              <Detail label={t.gettingThere}>
                <Legs journeys={journeysIn} dict={dict} />
              </Detail>
              <Detail label={t.afterwards}>
                <Legs journeys={journeysOut} dict={dict} />
                {next && (
                  <span className="mt-1 block font-normal">
                    {fmt(t.next, { title: next.title, time: formatTime(next.officialStart) })}
                    {gapOut?.status === "conflict"
                      ? t.clash
                      : gapOut?.leaveBy && gapOut.travelMinutes
                        ? fmt(t.leaveBy, { time: formatTime(gapOut.leaveBy) })
                        : "."}
                  </span>
                )}
              </Detail>
            </dl>
          </CardBody>
        </Card>

        {((manage && p.tasks.length > 0) || p.attachments.length > 0) && (
          <Card className="print:break-inside-avoid">
            <CardHeader title={t.papersAndTasks} />
            <CardBody>
              <dl>
                {p.attachments.length > 0 && (
                  <Detail label={t.papers}>
                    <ul className="font-normal">
                      {p.attachments.map((a) => (
                        <li key={a.id}>{a.fileName}</li>
                      ))}
                    </ul>
                  </Detail>
                )}
                {manage && p.tasks.length > 0 && (
                  <Detail label={t.openTasks}>
                    <ul className="font-normal">
                      {p.tasks.map((tk) => (
                        <li key={tk.id}>
                          {tk.title} <span className="text-muted">({dict.tasks.status[tk.status]})</span>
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
            <CardHeader title={t.latest} icon={<History />} description={t.latestDesc} />
            <CardBody>
              <ChangeList entries={changes} show={10} />
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}
