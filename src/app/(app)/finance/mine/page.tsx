import type { Metadata } from "next";
import { Paperclip } from "lucide-react";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { EVERYONE, requireUser } from "@/lib/authz";
import { formatPaise, type ExpenseCategoryValue } from "@/lib/labels";
import { balanceWording } from "@/lib/staff-money";
import { todayKey } from "@/lib/time";
import { shortDate } from "@/i18n/dates";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { myMoney } from "@/server/staff-view";
import { MyExpenseDialog } from "../finance-forms";

export const metadata: Metadata = { title: "My money" };

// Every login's own money, and nothing of anybody else's: a staff login is stored as its staff row,
// everybody else as their account (the same keys the office's "Staff money" list uses).
export default async function MyMoneyPage() {
  const user = await requireUser(EVERYONE);
  const [t, locale] = await Promise.all([getDictionary().then((d) => d.money), getLocale()]);
  const m = t.mine;
  const mine = await myMoney(user);

  if (mine === null) {
    return (
      <>
        <PageHeader title={m.title} description={m.description} />
        <Alert tone="warning">{m.noSpender}</Alert>
      </>
    );
  }
  const { executives, expenses, lines } = mine;
  if (executives.length === 0) {
    return (
      <>
        <PageHeader title={m.title} description={m.description} />
        <EmptyState title={m.empty} />
      </>
    );
  }
  const cards = lines.filter((x) => x.line !== null || expenses.some((e) => e.executiveId === x.executive.id));
  const wording = (b: number) => {
    const w = balanceWording(b);
    return w.kind === "holds" ? fmt(m.holds, { amount: formatPaise(w.amountPaise) }) : w.kind === "owed" ? fmt(m.owed, { amount: formatPaise(w.amountPaise) }) : m.even;
  };
  const tone = { PENDING: "warning", APPROVED: "success", REJECTED: "danger" } as const;

  return (
    <>
      <PageHeader title={m.title} description={m.description} addDialog={<MyExpenseDialog today={todayKey()} executives={executives.map((e) => ({ value: e.id, label: e.name }))} />} />
      {cards.length === 0 && <p className="mb-5 text-sm text-muted">{m.noExpenses}</p>}
      <div className="space-y-5">
        {cards.map(({ executive, line }) => {
          const balance = line?.balancePaise ?? 0;
          const own = expenses.filter((e) => e.executiveId === executive.id);
          return (
            <Card key={executive.id}>
              <CardHeader title={executive.name} description={m.balance} action={<span className="text-lg font-bold tabular-nums">{formatPaise(balance)}</span>} />
              <CardBody>
                <p className="mb-3 text-sm font-semibold">{wording(balance)}</p>
                <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-4">
                  {[
                    [m.given, line?.givenPaise ?? 0],
                    [m.returned, line?.returnedPaise ?? 0],
                    [m.paidBack, line?.paidBackPaise ?? 0],
                    [m.spent, line?.spentPaise ?? 0],
                  ].map(([label, v]) => (
                    <div key={String(label)}>
                      <dt>{label}</dt>
                      <dd className="font-medium tabular-nums text-ink-soft">{formatPaise(Number(v))}</dd>
                    </div>
                  ))}
                </dl>
                <h2 className="mb-1 text-sm font-semibold">{m.myExpenses}</h2>
                {own.length === 0 ? (
                  <p className="py-3 text-sm text-muted">{m.noExpenses}</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {own.map((e) => (
                      <li key={e.id} className="flex flex-wrap items-center gap-3 py-3">
                        <div className="w-16 shrink-0 text-xs text-muted">{shortDate(e.spentOn, locale)}</div>
                        <div className="min-w-0 flex-1 basis-40">
                          <p className="break-words text-sm font-semibold">{e.description}</p>
                          <p className="break-words text-xs text-muted">{[t.category[e.category as ExpenseCategoryValue], e.mode ? t.mode[e.mode] : null, e.status === "REJECTED" && e.decisionNote ? fmt(t.pending.rejectedWith, { reason: e.decisionNote }) : null].filter(Boolean).join(" · ")}</p>
                        </div>
                        {e.hasReceipt && (
                          <a href={`/api/receipts/${e.id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-brand-700 underline">
                            <Paperclip className="size-4" aria-hidden="true" /> {t.entries.bill}
                          </a>
                        )}
                        <div className="shrink-0 font-semibold tabular-nums">{formatPaise(e.amountPaise)}</div>
                        <Badge tone={tone[e.status]}>{t.status[e.status]}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>
    </>
  );
}
