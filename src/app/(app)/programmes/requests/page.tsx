import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, CardBody, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { USER_MANAGERS } from "@/lib/permissions";
import { addDaysKey, parseDateKey, todayKey } from "@/lib/time";
import { EndLending, LendForm, type LendOption } from "./lend-form";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { fromStored } from "@/lib/change-requests";
import { prisma } from "@/lib/db";
import { fullWhere } from "@/server/programme-privacy";
import { formatTime } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate } from "@/i18n/dates";
import { approvableExecutiveIds, describeSlot } from "@/server/change-requests";
import { actorName } from "@/lib/hidden-admin";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).programmes.requests.title };
}

// Every pending change to a confirmed programme the user may see. Decisions are made on the programme page,
// where the day's clash check is shown next to the proposal.
export default async function ChangeRequestsPage() {
  const [user, dict, locale] = await Promise.all([requireUser(MANAGERS), getDictionary(), getLocale()]);
  const t = dict.programmes.requests;
  const dt = (d: Date) => `${shortDate(d, locale)}, ${formatTime(d)}`;
  const [visible, approvable] = await Promise.all([visibleExecutiveIds(user), approvableExecutiveIds(user)]);
  const rows = await prisma.programmeChangeRequest.findMany({
    where: { status: "PENDING", programme: { ...(visible === null ? {} : { executiveId: { in: visible } }), ...fullWhere(user) } },
    include: { programme: { select: { id: true, title: true, executiveId: true, executive: { select: { name: true } } } }, requestedBy: { select: { name: true, role: true } } },
    orderBy: { createdAt: "asc" },
  });
  const mayDecide = (executiveId: string, requestedById: string) => requestedById !== user.id && (approvable === null || approvable.includes(executiveId));

  // Handing over approvals: the executives this person may lend for (all for Global Admin and Lead PA,
  // else those they are Primary PA of), with their backup PAs; and the hand-overs not over yet.
  const today = todayKey();
  const lendFor = USER_MANAGERS.includes(user.role)
    ? await prisma.executive.findMany({ where: { active: true, ...(visible === null ? {} : { id: { in: visible } }) }, select: { id: true } }).then((r) => r.map((e) => e.id))
    : await prisma.executiveAssignment.findMany({ where: { userId: user.id, role: "PRIMARY" }, select: { executiveId: true } }).then((r) => r.map((a) => a.executiveId));
  const [backups, loans] = await Promise.all([
    prisma.executiveAssignment.findMany({
      where: { executiveId: { in: lendFor }, role: "BACKUP", userId: { not: user.id }, user: { role: "pa", deletedAt: null, OR: [{ banned: false }, { banned: null }] } },
      select: { executiveId: true, userId: true, user: { select: { name: true } }, executive: { select: { name: true } } },
      orderBy: [{ executive: { name: "asc" } }, { user: { name: "asc" } }],
    }),
    prisma.approvalDelegation.findMany({
      where: { endedAt: null, endsOn: { gte: parseDateKey(today)! }, OR: [{ executiveId: { in: lendFor } }, { userId: user.id }] },
      select: { id: true, userId: true, startsOn: true, endsOn: true, user: { select: { name: true } }, executive: { select: { name: true } } },
      orderBy: { startsOn: "asc" },
    }),
  ]);
  const options: LendOption[] = [];
  for (const b of backups) {
    let o = options.find((x) => x.executiveId === b.executiveId);
    if (!o) options.push((o = { executiveId: b.executiveId, name: b.executive.name, people: [] }));
    o.people.push({ value: b.userId, label: b.user.name });
  }
  const day = (d: Date) => shortDate(d, locale);
  const key = (d: Date) => d.toISOString().slice(0, 10);
  const lend = dict.programmes.lend;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.title} description={t.desc} back={{ href: "/programmes", label: t.back }} />
      <Card>
        <CardBody>
          {rows.length === 0 ? (
            <EmptyState title={t.nothing} description={t.nothingDesc} />
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((r) => {
                const proposed = r.kind === "RESCHEDULE" ? fromStored(r.proposed) : null;
                const decide = mayDecide(r.programme.executiveId, r.requestedById);
                return (
                  <li key={r.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 text-sm">
                      <Link href={`/programmes/${r.programme.id}`} className="font-semibold hover:underline">
                        {r.programme.title}
                      </Link>
                      <p>{r.kind === "CANCEL" ? t.cancel : proposed ? fmt(t.newTime, { slot: describeSlot(proposed) }) : t.newTimeOrVenue}</p>
                      <p className="text-muted">{fmt(t.reason, { reason: r.reason })}</p>
                      <p className="text-muted">
                        {[actorName(r.requestedBy, user.role), dt(r.createdAt)].filter(Boolean).join(", ")} · {r.programme.executive.name}
                      </p>
                    </div>
                    <Badge tone={decide ? "warning" : "neutral"}>{decide ? t.decide : r.requestedById === user.id ? t.yours : t.waiting}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>
      {(lendFor.length > 0 || loans.length > 0) && (
        <Card className="mt-4">
          <CardHeader title={lend.title} description={lend.desc} />
          <CardBody className="space-y-4">
            {loans.length === 0 ? (
              <p className="text-sm text-muted">{lend.none}</p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {loans.map((l) => (
                  <li key={l.id} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold">{fmt(lend.row, { person: l.user.name, executive: l.executive.name })}</p>
                      <p className="text-muted">{fmt(lend.days, { from: day(l.startsOn), until: day(l.endsOn) })}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={key(l.startsOn) <= today ? "success" : "neutral"}>{key(l.startsOn) <= today ? lend.now : lend.later}</Badge>
                      <EndLending id={l.id} giveBack={l.userId === user.id} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {lendFor.length > 0 &&
              (options.length === 0 ? (
                <p className="text-sm text-muted">{lend.noBackup}</p>
              ) : (
                <div className="border-t border-line pt-4">
                  <LendForm options={options} today={today} until={addDaysKey(today, 2)} />
                </div>
              ))}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
