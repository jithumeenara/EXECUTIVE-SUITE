import type { Metadata } from "next";
import { Badge, Card, CardBody, CardHeader, EmptyState, ButtonLink, PageHeader, cn } from "@/components/ui";
import { QuerySelect } from "@/components/pickers";
import { MANAGERS, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { formatPaise } from "@/lib/labels";
import { balanceWording, totalWithStaff } from "@/lib/staff-money";
import { todayKey } from "@/lib/time";
import { shortDate } from "@/i18n/dates";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { isScheduleApprover } from "@/server/change-requests";
import { resolveExecutive } from "@/server/executives";
import { moneyPeople, staffLines } from "@/server/finance";
import { isGlobalAdmin, seesGlobalAdmin } from "@/lib/hidden-admin";
import { DeleteStaffMoney, StaffMoneyDialog } from "../finance-forms";

export const metadata: Metadata = { title: "Staff money" };

export default async function StaffMoneyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser(MANAGERS);
  const [t, locale] = await Promise.all([getDictionary().then((d) => d.money), getLocale()]);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title={t.noExecutive} action={<ButtonLink href="/settings/executives/new">{t.addExecutive}</ButtonLink>} />;
  const s = t.staff;
  const anAdmin = (await getDictionary()).common.anAdmin;
  const [lines, people, entries, approver] = await Promise.all([
    staffLines(executive.id, undefined, undefined, { role: user.role, anAdmin: (await getDictionary()).common.anAdmin }),
    moneyPeople(executive.id, user.role),
    prisma.staffMoney.findMany({
      where: { executiveId: executive.id },
      include: { user: { select: { name: true, role: true } }, driver: { select: { name: true } } },
      orderBy: [{ onDate: "desc" }, { createdAt: "desc" }],
      take: 30,
    }),
    isScheduleApprover(user, executive.id),
  ]);
  const wording = (b: number) => {
    const w = balanceWording(b);
    return w.kind === "holds" ? fmt(s.holds, { amount: formatPaise(w.amountPaise) }) : w.kind === "owed" ? fmt(s.owed, { amount: formatPaise(w.amountPaise) }) : s.even;
  };

  return (
    <>
      <PageHeader
        title={s.title}
        description={s.description}
        back={{ href: `/finance?exec=${executive.id}`, label: s.back }}
        addDialog={<StaffMoneyDialog executiveId={executive.id} today={todayKey()} people={people.map((p) => ({ value: p.key, label: p.name }))} />}
        actions={executives.length > 1 ? <QuerySelect param="exec" value={executive.id} label={t.executive} options={executives.map((e) => ({ value: e.id, label: e.name }))} /> : undefined}
      />
      <Card className="mb-5">
        <CardHeader title={s.total} description={s.asOf} action={<span className="text-lg font-bold tabular-nums">{formatPaise(totalWithStaff(lines))}</span>} />
        <CardBody>
          {lines.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">{s.empty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {lines.map((l) => {
                const w = balanceWording(l.balancePaise);
                return (
                  <li key={l.key} className="py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="min-w-0 break-words font-semibold">{l.name}</p>
                      <Badge tone={w.kind === "owed" ? "warning" : w.kind === "holds" ? "info" : "success"}>{wording(l.balancePaise)}</Badge>
                    </div>
                    <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-muted sm:grid-cols-4">
                      {[
                        [s.given, l.givenPaise],
                        [s.returned, l.returnedPaise],
                        [s.paidBack, l.paidBackPaise],
                        [s.spent, l.spentPaise],
                      ].map(([label, v]) => (
                        <div key={String(label)} className="flex justify-between gap-2 sm:block">
                          <dt>{label}</dt>
                          <dd className="font-medium tabular-nums text-ink-soft">{formatPaise(Number(v))}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={s.entries} />
        <CardBody>
          {entries.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">{s.noEntries}</p>
          ) : (
            <ul className="divide-y divide-line">
              {entries.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="w-16 shrink-0 text-xs text-muted">{shortDate(e.onDate, locale)}</div>
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="break-words text-sm font-semibold">{(e.user && (isGlobalAdmin(e.user.role) && !seesGlobalAdmin(user.role) ? anAdmin : e.user.name)) ?? e.driver?.name ?? t.noName}</p>
                    <p className="break-words text-xs text-muted">{[s.kindShort[e.kind], t.mode[e.mode], e.note].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className={cn("shrink-0 font-semibold tabular-nums", e.kind === "GIVEN" ? "text-ink" : "text-success-600")}>{formatPaise(e.amountPaise)}</div>
                  {(approver || e.createdById === user.id) && <DeleteStaffMoney id={e.id} />}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </>
  );
}
