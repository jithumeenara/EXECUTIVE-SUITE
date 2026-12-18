import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, Paperclip, Printer, Wallet } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, PageHeader, buttonClass, cn } from "@/components/ui";
import { QuerySelect } from "@/components/pickers";
import { MANAGERS, requireUser } from "@/lib/authz";
import { EXPENSE_CATEGORIES, formatPaise, type ExpenseCategoryValue } from "@/lib/labels";
import { canCloseMonth, canReopenMonth, previousMonthKey } from "@/lib/month-close";
import { todayKey } from "@/lib/time";
import { monthName, shortDate } from "@/i18n/dates";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { isScheduleApprover } from "@/server/change-requests";
import { resolveExecutive } from "@/server/executives";
import { getMonthStatement } from "@/server/finance";
import { ApproveButton, CloseMonthButton, RejectDialog, ReopenDialog } from "./finance-forms";

export const metadata: Metadata = { title: "Money" };

export default async function FinancePage({ searchParams }: PageProps<"/finance">) {
  const user = await requireUser(MANAGERS);
  const [t, locale] = await Promise.all([getDictionary().then((d) => d.money), getLocale()]);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title={t.noExecutive} action={<ButtonLink href="/settings/executives/new">{t.addExecutive}</ButtonLink>} />;

  const monthKey = typeof sp.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : todayKey().slice(0, 7);
  const [year, m] = monthKey.split("-").map(Number);
  const [st, approver] = await Promise.all([getMonthStatement(executive.id, year, m - 1, undefined, { id: user.id, role: user.role, anAdmin: (await getDictionary()).common.anAdmin }), isScheduleApprover(user, executive.id)]);
  const label = monthName(year, m - 1, locale);
  const shift = (n: number) => new Date(Date.UTC(year, m - 1 + n, 1)).toISOString().slice(0, 7);
  const qs = (month: string) => `month=${month}&exec=${executive.id}`;
  const closed = st.closed;
  const prevLabel = monthName(Number(previousMonthKey(monthKey).slice(0, 4)), Number(previousMonthKey(monthKey).slice(5)) - 1, locale);
  const maxCat = Math.max(1, ...st.byCategory.map((c) => c.total));
  const modeLabel = (mode: string | null) => (mode ? t.mode[mode as "CASH" | "BANK" | "UPI"] : t.dash);
  const who = (e: { spentByUser: { name: string } | null; spentByDriver: { name: string } | null }) => e.spentByUser?.name ?? e.spentByDriver?.name ?? null;

  const entries = [
    ...st.advances.map((a) => ({ id: a.id, kind: "advance" as const, date: a.receivedOn, label: a.source ? fmt(t.entries.advanceFrom, { source: a.source }) : t.entries.advance, sub: [modeLabel(a.mode), a.note].filter((x) => x && x !== t.dash).join(" · "), amount: a.amountPaise, bill: false })),
    ...st.expenses.map((e) => ({
      id: e.id,
      kind: "expense" as const,
      date: e.spentOn,
      label: e.description,
      sub: [t.category[e.category as ExpenseCategoryValue], modeLabel(e.mode), who(e) ? fmt(t.entries.paidBy, { name: who(e)! }) : null, e.paidTo, e.programme?.title].filter(Boolean).join(" · "),
      amount: -e.amountPaise,
      bill: Boolean(e.receiptKey),
    })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());

  const cards: { label: string; value: number; hint?: string; strong?: boolean }[] = [
    { label: t.cards.opening, value: st.opening },
    { label: t.cards.advances, value: st.advanceTotal },
    { label: t.cards.expenses, value: st.expenseTotal },
    { label: t.cards.withStaff, value: st.withStaff, hint: t.cards.withStaffHint },
    { label: t.cards.closing, value: st.closing, strong: true },
  ];

  return (
    <>
      <PageHeader
        title={t.title}
        description={t.description}
        add={{ href: `/finance/expenses/new?exec=${executive.id}`, label: t.addExpense }}
        actions={
          <>
            <ButtonLink href={`/finance/advances/new?exec=${executive.id}`} variant="secondary" size="sm">
              {t.addAdvance}
            </ButtonLink>
            <ButtonLink href={`/finance/staff?exec=${executive.id}`} variant="secondary" size="sm">
              <Wallet className="size-4" aria-hidden="true" /> {t.staffMoney}
            </ButtonLink>
            <ButtonLink href="/finance/mine" variant="ghost" size="sm">
              {t.myMoney}
            </ButtonLink>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={`/finance?${qs(shift(-1))}`} className={buttonClass("secondary", "sm")} aria-label={t.prevMonth}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Link>
        <span className="min-w-36 text-center font-semibold">{label}</span>
        <Link href={`/finance?${qs(shift(1))}`} className={buttonClass("secondary", "sm")} aria-label={t.nextMonth}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
        {executives.length > 1 && <QuerySelect param="exec" value={executive.id} label={t.executive} options={executives.map((e) => ({ value: e.id, label: e.name }))} />}
        <div className="ml-auto flex flex-wrap items-center gap-1" role="group" aria-label={t.download.label}>
          <a href={`/api/finance/export?month=${monthKey}&exec=${executive.id}&format=csv`} className={buttonClass("ghost", "sm")}>
            <Download className="size-4" aria-hidden="true" /> {t.download.csv}
          </a>
          <a href={`/api/finance/export?month=${monthKey}&exec=${executive.id}&format=xlsx`} className={buttonClass("ghost", "sm")}>
            <FileSpreadsheet className="size-4" aria-hidden="true" /> {t.download.excel}
          </a>
          <Link href={`/finance/print?${qs(monthKey)}`} className={buttonClass("ghost", "sm")}>
            <Printer className="size-4" aria-hidden="true" /> {t.download.pdf}
          </Link>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        {closed ? (
          <>
            <Badge tone="success">{t.closing.closedBadge}</Badge>
            <span className="text-sm text-muted">{fmt(t.closing.closedBy, { date: shortDate(closed.closedAt, locale), name: closed.closedBy?.name ?? t.noName })}</span>
            {canReopenMonth(user.role) && <ReopenDialog executiveId={executive.id} month={monthKey} monthLabel={label} />}
          </>
        ) : (
          canCloseMonth({ role: user.role, isApprover: approver }) && monthKey <= todayKey().slice(0, 7) && <CloseMonthButton executiveId={executive.id} month={monthKey} monthLabel={label} />
        )}
      </div>

      <section aria-label={t.cards.summary} className="mb-2 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {cards.map((s) => (
          <Card key={s.label} className={cn(s.strong && "border-brand-100")}>
            <div className="p-4 sm:p-5">
              <div className="text-sm text-muted">{s.label}</div>
              <div className={cn("mt-1 text-xl font-bold tabular-nums sm:text-2xl", s.strong && s.value < 0 && "text-brand-700")}>{formatPaise(s.value)}</div>
              {s.hint && <div className="mt-1 text-xs text-muted">{s.hint}</div>}
            </div>
          </Card>
        ))}
      </section>
      <p className="mb-5 text-sm text-muted">{fmt(t.cards.broughtForward, { month: prevLabel, amount: formatPaise(st.opening) })}</p>

      {st.pending.length > 0 && (
        <Card className="mb-5">
          <CardHeader title={t.pending.title} description={t.pending.hint} />
          <CardBody>
            <ul className="divide-y divide-line">
              {st.pending.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="w-16 shrink-0 text-xs text-muted">{shortDate(e.spentOn, locale)}</div>
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="break-words text-sm font-semibold">{e.description}</p>
                    <p className="break-words text-xs text-muted">{[t.category[e.category as ExpenseCategoryValue], modeLabel(e.mode), who(e) ? fmt(t.pending.by, { name: who(e)! }) : null].filter(Boolean).join(" · ")}</p>
                  </div>
                  {e.receiptKey && (
                    <a href={`/api/receipts/${e.id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-brand-700 underline">
                      <Paperclip className="size-4" aria-hidden="true" /> {t.entries.bill}
                    </a>
                  )}
                  <div className="shrink-0 font-semibold tabular-nums">{formatPaise(e.amountPaise)}</div>
                  {approver && !closed ? (
                    <div className="flex shrink-0 items-start gap-2">
                      <ApproveButton id={e.id} />
                      <RejectDialog id={e.id} />
                    </div>
                  ) : (
                    <Badge tone="warning">{t.pending.waiting}</Badge>
                  )}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={t.entries.title} description={fmt(t.entries.count, { n: entries.length })} />
          <CardBody>
            {entries.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">{t.entries.empty}</p>
            ) : (
              <ul className="divide-y divide-line">
                {entries.map((e) => {
                  const body = (
                    <>
                      <div className="w-16 shrink-0 text-xs text-muted">{shortDate(e.date, locale)}</div>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold">{e.label}</p>
                        {e.sub && <p className="break-words text-xs text-muted">{e.sub}</p>}
                      </div>
                      {e.bill && <Paperclip className="size-4 shrink-0 text-muted" aria-label={t.entries.hasBill} />}
                      <div className={cn("shrink-0 font-semibold tabular-nums", e.amount > 0 ? "text-success-600" : "text-ink")}>
                        {e.amount > 0 ? "+" : "−"}
                        {formatPaise(Math.abs(e.amount))}
                      </div>
                    </>
                  );
                  const key = `${e.kind}-${e.id}`;
                  return (
                    <li key={key}>
                      {closed ? (
                        <div className="flex items-center gap-3 py-3">{body}</div>
                      ) : (
                        <Link href={`/finance/${e.kind === "advance" ? "advances" : "expenses"}/${e.id}/edit`} className="flex items-center gap-3 py-3 hover:bg-canvas">
                          {body}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t.byCategory} />
          <CardBody>
            {st.byCategory.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">{t.noCategory}</p>
            ) : (
              <ul className="space-y-3">
                {EXPENSE_CATEGORIES.map((c) => st.byCategory.find((x) => x.category === c)).filter((c) => c !== undefined).map((c) => (
                  <li key={c.category}>
                    <div className="flex justify-between gap-2 text-sm">
                      <span>{t.category[c.category]}</span>
                      <span className="font-semibold tabular-nums">{formatPaise(c.total)}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-canvas">
                      <div className="h-2 rounded-full bg-brand-600" style={{ width: `${(c.total / maxCat) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      {st.rejected.length > 0 && (
        <Card className="mt-5">
          <CardHeader title={t.status.REJECTED} />
          <CardBody>
            <ul className="divide-y divide-line">
              {st.rejected.map((e) => (
                <li key={e.id}>
                  <Link href={`/finance/expenses/${e.id}/edit`} className="flex items-center gap-3 py-3 hover:bg-canvas">
                    <div className="w-16 shrink-0 text-xs text-muted">{shortDate(e.spentOn, locale)}</div>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold">{e.description}</p>
                      {e.decisionNote && <p className="break-words text-xs text-muted">{fmt(t.pending.rejectedWith, { reason: e.decisionNote })}</p>}
                    </div>
                    <div className="shrink-0 font-semibold tabular-nums text-muted">{formatPaise(e.amountPaise)}</div>
                  </Link>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}
    </>
  );
}
