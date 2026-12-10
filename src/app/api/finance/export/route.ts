import { NextResponse, type NextRequest } from "next/server";
import { MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { toCsv } from "@/lib/csv";
import { EXPENSE_CATEGORY } from "@/lib/labels";
import { getMonthStatement } from "@/server/finance";

// Route Handlers are public endpoints: authorise inside, like Server Actions.
export async function GET(request: NextRequest) {
  let user;
  try {
    user = await authorize(MANAGERS);
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const month = request.nextUrl.searchParams.get("month") ?? "";
  const exec = request.nextUrl.searchParams.get("exec") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month) || !/^[0-9a-f-]{36}$/i.test(exec)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    await assertExecutiveVisible(user, exec);
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const [y, m] = month.split("-").map(Number);
  const st = await getMonthStatement(exec, y, m - 1);
  const rupees = (p: number) => (p / 100).toFixed(2);
  const rows: unknown[][] = [
    ["Date", "Type", "Category", "Description", "Paid to / Source", "Programme", "Amount (INR)"],
    ["", "Opening balance", "", "", "", "", rupees(st.opening)],
    ...st.advances.map((a) => [a.receivedOn.toISOString().slice(0, 10), "Advance", "", a.note ?? "", a.source ?? "", "", rupees(a.amountPaise)]),
    ...st.expenses.map((e) => [e.spentOn.toISOString().slice(0, 10), "Expense", EXPENSE_CATEGORY[e.category], e.description, e.paidTo ?? "", e.programme?.title ?? "", rupees(-e.amountPaise)]),
    ["", "Closing balance", "", "", "", "", rupees(st.closing)],
  ];
  return new NextResponse(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="executive-suite-finance-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
