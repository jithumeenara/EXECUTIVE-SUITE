import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Download, Plus } from "lucide-react";
import { ButtonLink, Card, CardBody, CardHeader, EmptyState, PageHeader, buttonClass, cn } from "@/components/ui";
import { QuerySelect } from "@/components/pickers";
import { MANAGERS, requireUser } from "@/lib/authz";
import { EXPENSE_CATEGORY, formatPaise } from "@/lib/labels";
import { formatDate, formatMonth, todayKey } from "@/lib/time";
import { resolveExecutive } from "@/server/executives";
import { getMonthStatement } from "@/server/finance";

export const metadata: Metadata = { title: "Finance" };

export default async function FinancePage({ searchParams }: PageProps<"/finance">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  const { executive, executives } = await resolveExecutive(user, sp.exec);
  if (!executive) return <EmptyState title="Add the executive's profile first" action={<ButtonLink href="/settings/executives/new">Add executive</ButtonLink>} />;

  const monthKey = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : todayKey().slice(0, 7);
  const [year, m] = monthKey.split("-").map(Number);
  const st = await getMonthStatement(executive.id, year, m - 1);
  const shift = (n: number) => {
    const d = new Date(Date.UTC(year, m - 1 + n, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  };
  const execQs = executives.length > 1 ? `&exec=${executive.id}` : "";
  const maxCat = Math.max(1, ...st.byCategory.map((c) => c.total));

  const entries = [
    ...st.advances.map((a) => ({ id: a.id, kind: "advance" as const, date: a.receivedOn, label: a.source ? `Advance · ${a.source}` : "Advance", sub: a.note, amount: a.amountPaise })),
    ...st.expenses.map((e) => ({ id: e.id, kind: "expense" as const, date: e.spentOn, label: e.description, sub: [EXPENSE_CATEGORY[e.category], e.paidTo, e.programme?.title].filter(Boolean).join(" · "), amount: -e.amountPaise })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());

  return (
    <>
      <PageHeader
        title="Finance"
        description="Advances, expenses and the running balance."
        actions={
          <>
            <ButtonLink href={`/finance/advances/new?exec=${executive.id}`} variant="secondary">
              <Plus className="size-4" aria-hidden="true" /> Advance
            </ButtonLink>
            <ButtonLink href={`/finance/expenses/new?exec=${executive.id}`}>
              <Plus className="size-4" aria-hidden="true" /> Expense
            </ButtonLink>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={`/finance?month=${shift(-1)}${execQs}`} className={buttonClass("secondary", "sm")} aria-label="Previous month">
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Link>
        <span className="min-w-36 text-center font-semibold">{formatMonth(year, m - 1)}</span>
        <Link href={`/finance?month=${shift(1)}${execQs}`} className={buttonClass("secondary", "sm")} aria-label="Next month">
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
        {executives.length > 1 && <QuerySelect param="exec" value={executive.id} label="Executive" options={executives.map((e) => ({ value: e.id, label: e.name }))} />}
        <a href={`/api/finance/export?month=${monthKey}&exec=${executive.id}`} className={buttonClass("ghost", "sm", "ml-auto")}>
          <Download className="size-4" aria-hidden="true" /> CSV
        </a>
      </div>

      <section aria-label="Balance" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Opening balance", value: st.opening },
          { label: "Advances", value: st.advanceTotal },
          { label: "Expenses", value: st.expenseTotal },
          { label: "Closing balance", value: st.closing, strong: true },
        ].map((s) => (
          <Card key={s.label} className={cn(s.strong && "border-brand-100")}>
            <div className="p-4 sm:p-5">
              <div className="text-sm text-muted">{s.label}</div>
              <div className={cn("mt-1 text-xl font-bold tabular-nums sm:text-2xl", s.strong && (s.value < 0 ? "text-brand-700" : "text-ink"))}>{formatPaise(s.value)}</div>
            </div>
          </Card>
        ))}
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Entries" description={`${entries.length} this month`} />
          <CardBody>
            {entries.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">No entries this month.</p>
            ) : (
              <ul className="divide-y divide-line">
                {entries.map((e) => (
                  <li key={`${e.kind}-${e.id}`}>
                    <Link href={`/finance/${e.kind === "advance" ? "advances" : "expenses"}/${e.id}/edit`} className="flex items-center gap-3 py-3 hover:bg-canvas">
                      <div className="w-16 shrink-0 text-xs text-muted">{formatDate(e.date)}</div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{e.label}</p>
                        {e.sub && <p className="truncate text-xs text-muted">{e.sub}</p>}
                      </div>
                      <div className={cn("shrink-0 font-semibold tabular-nums", e.amount > 0 ? "text-success-600" : "text-ink")}>
                        {e.amount > 0 ? "+" : "−"}
                        {formatPaise(Math.abs(e.amount))}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Expenses by category" />
          <CardBody>
            <ul className="space-y-3">
              {st.byCategory.map((c) => (
                <li key={c.category}>
                  <div className="flex justify-between text-sm">
                    <span>{EXPENSE_CATEGORY[c.category]}</span>
                    <span className="font-semibold tabular-nums">{formatPaise(c.total)}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-canvas">
                    <div className="h-2 rounded-full bg-brand-600" style={{ width: `${(c.total / maxCat) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
