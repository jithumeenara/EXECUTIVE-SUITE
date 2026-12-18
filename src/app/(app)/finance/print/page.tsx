import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { MANAGERS, assertExecutiveVisible, requireUser } from "@/lib/authz";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { formatPaise, type ExpenseCategoryValue } from "@/lib/labels";
import { monthStartOf } from "@/lib/month-close";
import { fmt } from "@/i18n";
import { monthName, shortDate } from "@/i18n/dates";
import { getDictionary, getLocale } from "@/i18n/server";
import { getMonthStatement } from "@/server/finance";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Money statement" };

// A clean statement to print or save as PDF (the browser's print dialog). The app's own bars are hidden on paper.
export default async function PrintStatementPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser(MANAGERS);
  const [t, locale] = await Promise.all([getDictionary().then((d) => d.money), getLocale()]);
  const sp = await searchParams;
  const month = typeof sp.month === "string" ? sp.month : "";
  const exec = typeof sp.exec === "string" ? sp.exec : "";
  if (!monthStartOf(month) || !/^[0-9a-f-]{36}$/i.test(exec)) notFound();
  try {
    await assertExecutiveVisible(user, exec);
  } catch {
    notFound();
  }
  const executive = await prisma.executive.findUnique({ where: { id: exec }, select: { name: true } });
  if (!executive) notFound();
  const [y, m] = month.split("-").map(Number);
  const st = await getMonthStatement(exec, y, m - 1, undefined, { id: user.id, role: user.role, anAdmin: (await getDictionary()).common.anAdmin });
  await audit(prisma, { actorId: user.id, action: "finance.export", entityType: "executive", entityId: exec, summary: `Opened the printable statement for ${month}` });
  const p = t.print;
  const label = monthName(y, m - 1, locale);
  const modeLabel = (mode: string | null) => (mode ? t.mode[mode as "CASH" | "BANK" | "UPI"] : t.dash);
  const row = "flex items-start gap-3 border-b border-line py-1.5 text-sm last:border-0 print:border-ink/20";
  if (!executive) return <EmptyState title={t.noExecutive} />;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={p.title} description={fmt(p.for, { executive: executive.name, month: label })} back={{ href: `/finance?month=${month}&exec=${exec}`, label: p.back }} actions={<PrintButton label={t.download.print} />} />
      <p className="mb-4 text-xs text-muted">
        {st.closed ? p.closed : p.open} · {fmt(p.printedOn, { date: shortDate(new Date(), locale) })}
      </p>

      <table className="mb-6 w-full text-sm">
        <tbody>
          {[
            [t.cards.opening, st.opening],
            [t.cards.advances, st.advanceTotal],
            [t.cards.expenses, st.expenseTotal],
            [t.cards.closing, st.closing],
            [t.cards.withStaff, st.withStaff],
          ].map(([l, v], i) => (
            <tr key={String(l)} className="border-b border-line print:border-ink/20">
              <th scope="row" className={`py-1.5 pr-3 text-left ${i === 3 ? "font-bold" : "font-medium"}`}>{l}</th>
              <td className={`py-1.5 text-right tabular-nums ${i === 3 ? "font-bold" : ""}`}>{formatPaise(Number(v))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {st.pending.length > 0 && <p className="mb-4 text-sm font-medium">{fmt(p.pendingNote, { n: st.pending.length })}</p>}

      <h2 className="mb-1 text-base font-semibold">{p.advances}</h2>
      {st.advances.length === 0 ? (
        <p className="mb-5 text-sm text-muted">{p.none}</p>
      ) : (
        <ul className="mb-5">
          {st.advances.map((a) => (
            <li key={a.id} className={row}>
              <span className="w-20 shrink-0 text-xs text-muted">{shortDate(a.receivedOn, locale)}</span>
              <span className="min-w-0 flex-1 break-words">{[a.source, modeLabel(a.mode), a.note].filter((x) => x && x !== t.dash).join(" · ") || t.entries.advance}</span>
              <span className="shrink-0 tabular-nums">{formatPaise(a.amountPaise)}</span>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mb-1 text-base font-semibold">{p.expenses}</h2>
      {st.expenses.length === 0 ? (
        <p className="mb-5 text-sm text-muted">{p.none}</p>
      ) : (
        <ul className="mb-5">
          {st.expenses.map((e) => (
            <li key={e.id} className={row}>
              <span className="w-20 shrink-0 text-xs text-muted">{shortDate(e.spentOn, locale)}</span>
              <span className="min-w-0 flex-1 break-words">
                {e.description}
                <span className="block text-xs text-muted">{[t.category[e.category as ExpenseCategoryValue], modeLabel(e.mode), e.spentByUser?.name ?? e.spentByDriver?.name, e.paidTo].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="shrink-0 tabular-nums">{formatPaise(e.amountPaise)}</span>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mb-1 text-base font-semibold">{p.staff}</h2>
      {st.staff.length === 0 ? (
        <p className="text-sm text-muted">{p.none}</p>
      ) : (
        <ul>
          {st.staff.map((l) => (
            <li key={l.key} className={row}>
              <span className="min-w-0 flex-1 break-words">{l.name}</span>
              <span className="shrink-0 tabular-nums">{formatPaise(l.balancePaise)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
