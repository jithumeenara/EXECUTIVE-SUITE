// Money between the office and one person (pure rules, unit-tested; no database here).
//
// balance = given + paid back - returned - their approved own expenses
//   positive: the person holds that much and has to give an account of it
//   negative: the office owes the person that much (they spent their own money)

export type StaffMoneyKindValue = "GIVEN" | "RETURNED" | "PAID_BACK";
export const STAFF_MONEY_KINDS = ["GIVEN", "RETURNED", "PAID_BACK"] as const satisfies readonly StaffMoneyKindValue[];

export interface Who {
  userId: string | null;
  driverId: string | null;
}

/** "u:<account id>" or "d:<staff row id>"; exactly one of the two must be set. */
export function personKey(who: Who): string {
  if ((who.userId === null) === (who.driverId === null)) throw new Error("A person is an account or a staff row, never both and never none.");
  return who.userId !== null ? `u:${who.userId}` : `d:${who.driverId}`;
}

export interface Totals {
  givenPaise: number;
  returnedPaise: number;
  paidBackPaise: number;
  spentPaise: number;
}

export function staffBalance(t: Totals): number {
  return t.givenPaise + t.paidBackPaise - t.returnedPaise - t.spentPaise;
}

export type BalanceWording = { kind: "holds" | "owed" | "even"; amountPaise: number };

export function balanceWording(balancePaise: number): BalanceWording {
  if (balancePaise > 0) return { kind: "holds", amountPaise: balancePaise };
  if (balancePaise < 0) return { kind: "owed", amountPaise: -balancePaise };
  return { kind: "even", amountPaise: 0 };
}

export interface PersonLine extends Totals {
  key: string;
  name: string;
  balancePaise: number;
}

/**
 * One line per person from the money entries and from the approved expenses people paid themselves
 * (an expense with neither account nor staff row was paid by the office and is not a person's).
 */
export function summarisePeople(
  entries: (Who & { kind: StaffMoneyKindValue; amountPaise: number })[],
  expenses: (Who & { amountPaise: number })[],
  names: Map<string, string>,
): PersonLine[] {
  const by = new Map<string, Totals>();
  const get = (key: string) => {
    let t = by.get(key);
    if (!t) by.set(key, (t = { givenPaise: 0, returnedPaise: 0, paidBackPaise: 0, spentPaise: 0 }));
    return t;
  };
  for (const e of entries) {
    const t = get(personKey(e));
    if (e.kind === "GIVEN") t.givenPaise += e.amountPaise;
    else if (e.kind === "RETURNED") t.returnedPaise += e.amountPaise;
    else t.paidBackPaise += e.amountPaise;
  }
  for (const x of expenses) {
    if (x.userId === null && x.driverId === null) continue;
    get(personKey(x)).spentPaise += x.amountPaise;
  }
  return [...by.entries()]
    .map(([key, t]) => ({ key, name: names.get(key) ?? "?", ...t, balancePaise: staffBalance(t) }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.key.localeCompare(b.key));
}

/** What all staff hold together ("with staff" on the statement). */
export function totalWithStaff(lines: { balancePaise: number }[]): number {
  return lines.reduce((s, l) => s + l.balancePaise, 0);
}
