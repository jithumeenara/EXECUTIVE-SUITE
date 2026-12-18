import "server-only";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { PAYMENT_MODE, type ExpenseCategoryValue, type PaymentModeValue } from "@/lib/labels";
import type { Cell, Sheet } from "@/lib/xlsx";
import type { MonthStatement } from "@/server/finance";

type T = Dictionary["money"];

const day = (d: Date) => d.toISOString().slice(0, 10);
const modeOf = (m: string | null, t: T) => (m ? (t.mode[m as PaymentModeValue] ?? PAYMENT_MODE[m as PaymentModeValue] ?? m) : t.dash);
const paidByOf = (e: { spentByUser: { name: string } | null; spentByDriver: { name: string } | null }, t: T) => e.spentByUser?.name ?? e.spentByDriver?.name ?? t.office;

/** The month as rows of cells (amounts in rupees as numbers). One source for the CSV and the Excel file. */
export function statementTables(st: MonthStatement, t: T, who: { executive: string; month: string }) {
  const x = t.export;
  const rupees = (p: number) => p / 100;
  const closedText = st.closed ? x.closed : x.open;
  const summary: Cell[][] = [
    [x.executive, who.executive],
    [x.month, who.month],
    [x.status, closedText],
    [x.openingBalance, rupees(st.opening)],
    [x.advances, rupees(st.advanceTotal)],
    [x.expenses, rupees(st.expenseTotal)],
    [x.closingBalance, rupees(st.closing)],
    [x.withStaff, rupees(st.withStaff)],
  ];
  const advances: Cell[][] = [
    [x.date, x.paidTo, x.mode, x.note, x.amount],
    ...st.advances.map((a): Cell[] => [day(a.receivedOn), a.source ?? "", modeOf(a.mode, t), a.note ?? "", rupees(a.amountPaise)]),
  ];
  const expenses: Cell[][] = [
    [x.date, x.category, x.description, x.paidTo, x.paidBy, x.programme, x.mode, x.hasBill, x.amount],
    ...st.expenses.map((e): Cell[] => [day(e.spentOn), t.category[e.category as ExpenseCategoryValue], e.description, e.paidTo ?? "", paidByOf(e, t), e.programme?.title ?? "", modeOf(e.mode, t), e.receiptKey ? x.yes : "", rupees(e.amountPaise)]),
  ];
  const staff: Cell[][] = [
    [x.person, x.given, x.returned, x.paidBack, x.spent, x.balance],
    ...st.staff.map((p): Cell[] => [p.name, rupees(p.givenPaise), rupees(p.returnedPaise), rupees(p.paidBackPaise), rupees(p.spentPaise), rupees(p.balancePaise)]),
  ];
  return { summary, advances, expenses, staff };
}

export function statementSheets(st: MonthStatement, t: T, who: { executive: string; month: string }): Sheet[] {
  const r = statementTables(st, t, who);
  return [
    { name: t.export.summary, rows: r.summary, header: false, widths: [28, 28] },
    { name: t.export.advances, rows: r.advances, widths: [12, 28, 10, 30, 14] },
    { name: t.export.expenses, rows: r.expenses, widths: [12, 18, 32, 20, 20, 24, 10, 8, 14] },
    { name: t.export.staff, rows: r.staff, widths: [28, 14, 14, 14, 14, 14] },
  ];
}

/** One CSV: summary, then advances, expenses and staff, each under its own heading. */
export function statementCsvRows(st: MonthStatement, t: T, who: { executive: string; month: string }): unknown[][] {
  const r = statementTables(st, t, who);
  const fixed = (rows: Cell[][]) => rows.map((row) => row.map((c) => (typeof c === "number" ? c.toFixed(2) : c)));
  return [
    ...fixed(r.summary),
    [],
    [t.export.advances],
    ...fixed(r.advances),
    [],
    [t.export.expenses],
    ...fixed(r.expenses),
    [],
    [t.export.staff],
    ...fixed(r.staff),
  ];
}

