"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError, EVERYONE, MANAGERS, assertExecutiveVisible, authorize, visibleExecutiveIds } from "@/lib/authz";
import { formObject, type FormState } from "@/lib/forms";
import { formatPaise } from "@/lib/labels";
import { canCloseMonth, closeFigures, monthKeyOfDate, monthStartOf } from "@/lib/month-close";
import { STAFF_MONEY_KINDS } from "@/lib/staff-money";
import { todayKey } from "@/lib/time";
import { fmt } from "@/i18n";
import { removeStoredFile } from "@/server/attachments";
import { isScheduleApprover } from "@/server/change-requests";
import { KEEP_HIDDEN } from "@/lib/hidden-admin";
import { assertMonthsOpen, getMonthStatement, lockMonths, moneyPeople, whoOf } from "@/server/finance";
import { fieldState, moneyError, moneyWords, pieces, receiptFile, saveExpenseEntry, splitKey } from "@/server/expenses";
import { listVisibleExecutives } from "@/server/executives";

// Every action: authorize(roles) first, then Zod, then the executive's visibility; for a change the
// executive of the EXISTING record. Every write audits inside its transaction and checks the month is open.

const done = () => revalidatePath("/", "layout");
const back = (month: string, executiveId: string) => `/finance?month=${month}&exec=${executiveId}`;

// ── Advances ────────────────────────────────────────────────

export async function saveAdvance(_: FormState, formData: FormData): Promise<FormState> {
  const t = await moneyWords();
  let to: string;
  try {
    const user = await authorize(MANAGERS);
    const p = pieces(t);
    const parsed = z.object({ id: p.id, executiveId: p.uuid, amountPaise: p.amount, receivedOn: p.date, mode: p.mode, source: p.text(120), note: p.text(500) }).safeParse(formObject(formData));
    if (!parsed.success) return fieldState(parsed.error, t);
    const { id, executiveId: postedExecutive, ...data } = parsed.data;
    let executiveId = postedExecutive;
    if (id) {
      const before = await prisma.advance.findUnique({ where: { id }, select: { executiveId: true } });
      if (!before) return { error: t.errors.gone };
      executiveId = before.executiveId; // an advance never moves to another executive
    }
    await assertExecutiveVisible(user, executiveId);
    await prisma.$transaction(async (tx) => {
      if (id) {
        const old = await tx.advance.findUnique({ where: { id }, select: { executiveId: true, receivedOn: true } });
        if (!old || old.executiveId !== executiveId) throw new AuthorizationError(t.errors.gone);
        await assertMonthsOpen(tx, executiveId, [old.receivedOn, data.receivedOn]);
        await tx.advance.update({ where: { id }, data });
        await audit(tx, { actorId: user.id, action: "advance.update", entityType: "advance", entityId: id, summary: `Updated advance ${formatPaise(data.amountPaise)} (${data.mode})` });
      } else {
        await assertMonthsOpen(tx, executiveId, [data.receivedOn]);
        const a = await tx.advance.create({ data: { ...data, executiveId, createdById: user.id } });
        await audit(tx, { actorId: user.id, action: "advance.create", entityType: "advance", entityId: a.id, summary: `Recorded advance ${formatPaise(data.amountPaise)} (${data.mode})` });
      }
    });
    to = back(monthKeyOfDate(data.receivedOn), executiveId);
  } catch (err) {
    return moneyError(err, t);
  }
  done();
  redirect(to);
}

// ── Expenses ────────────────────────────────────────────────

/** The office form: who paid may be the office or one of the executive's people. */
export async function saveExpense(_: FormState, formData: FormData): Promise<FormState> {
  const t = await moneyWords();
  let to: string;
  try {
    const user = await authorize(MANAGERS);
    const p = pieces(t);
    const parsed = z
      .object({
        id: p.id,
        executiveId: p.uuid,
        amountPaise: p.amount,
        spentOn: p.date,
        category: p.category,
        mode: p.mode,
        description: p.required(200),
        paidTo: p.text(120),
        programmeId: z.string().optional().transform((v) => ((v ?? "").trim() === "" ? null : v!.trim())).pipe(z.uuid(t.errors.chooseOne).nullable()),
        spentBy: z.string().optional().transform((v) => (v ?? "").trim()),
        removeReceipt: z.string().optional(),
      })
      .safeParse(formObject(formData));
    if (!parsed.success) return fieldState(parsed.error, t);
    const { id, removeReceipt, spentBy: sent, ...data } = parsed.data;
    let executiveId = data.executiveId;
    let current = "";
    if (id) {
      const before = await prisma.expense.findUnique({ where: { id }, select: { executiveId: true, spentByUserId: true, spentByDriverId: true } });
      if (!before) return { error: t.errors.gone };
      executiveId = before.executiveId;
      current = before.spentByUserId ? `u:${before.spentByUserId}` : before.spentByDriverId ? `d:${before.spentByDriverId}` : "";
    }
    await assertExecutiveVisible(user, executiveId);
    // "keep": the payer already named, whom this user may not see (src/lib/hidden-admin.ts).
    const key = sent === KEEP_HIDDEN ? current : sent;
    let spentBy: { userId: string | null; driverId: string | null } = { userId: null, driverId: null };
    if (key !== "") {
      const who = splitKey(key);
      // The person already named on the expense may stay, even if they are no longer in the list.
      const allowed = who ? (key === current ? who : whoOf(key, await moneyPeople(executiveId, user.role))) : null;
      if (!allowed) return { error: t.errors.fixFields, fieldErrors: { spentBy: t.errors.personNotAllowed } };
      spentBy = allowed;
    }
    const saved = await saveExpenseEntry(user, { ...data, id, executiveId, spentBy }, receiptFile(formData), removeReceipt === "1", t);
    to = back(saved.month, executiveId);
  } catch (err) {
    return moneyError(err, t);
  }
  done();
  redirect(to);
}

/** "My money": a person adds an expense they paid themselves. Never sets another person or a status. */
export async function saveMyExpense(_: FormState, formData: FormData): Promise<FormState> {
  const t = await moneyWords();
  try {
    const user = await authorize(EVERYONE);
    const p = pieces(t);
    const parsed = z
      .object({ executiveId: p.uuid, amountPaise: p.amount, spentOn: p.date, category: p.category, mode: p.mode, description: p.required(200), paidTo: p.text(120) })
      .safeParse(formObject(formData));
    if (!parsed.success) return fieldState(parsed.error, t);
    const data = parsed.data;
    const ids = await visibleExecutiveIds(user);
    if (ids !== null && !ids.includes(data.executiveId)) return { error: t.errors.notYours };
    if (!(await listVisibleExecutives(user)).some((e) => e.id === data.executiveId)) return { error: t.errors.notYours };
    // A staff login is a staff row (so it matches the staff money list); everybody else is their own account.
    let spentBy: { userId: string | null; driverId: string | null };
    if (user.role === "staff") {
      if (!user.staff?.driverId) return { error: t.errors.noSpender };
      spentBy = { userId: null, driverId: user.staff.driverId };
    } else spentBy = { userId: user.id, driverId: null };
    const saved = await saveExpenseEntry(user, { ...data, programmeId: null, spentBy }, receiptFile(formData), false, t);
    done();
    return { ok: true, message: saved.counted ? t.mine.savedApproved : t.mine.saved };
  } catch (err) {
    return moneyError(err, t);
  }
}

const idOnly = z.object({ id: z.uuid() });

/** Approve a waiting expense. A repeated tap counts once (conditional update). */
export async function approveExpense(_: FormState, formData: FormData): Promise<FormState> {
  const t = await moneyWords();
  try {
    const user = await authorize(MANAGERS);
    const parsed = idOnly.safeParse(formObject(formData));
    if (!parsed.success) return { error: t.errors.gone };
    const e = await prisma.expense.findUnique({ where: { id: parsed.data.id }, select: { executiveId: true } });
    if (!e) return { error: t.errors.gone };
    await assertExecutiveVisible(user, e.executiveId);
    if (!(await isScheduleApprover(user, e.executiveId))) return { error: t.errors.notApprover };
    const result = await prisma.$transaction(async (tx) => {
      const row = await tx.expense.findUnique({ where: { id: parsed.data.id } });
      if (!row) throw new AuthorizationError(t.errors.gone);
      await assertMonthsOpen(tx, row.executiveId, [row.spentOn]);
      const res = await tx.expense.updateMany({ where: { id: row.id, status: "PENDING" }, data: { status: "APPROVED", decidedById: user.id, decidedAt: new Date(), decisionNote: null } });
      if (!res.count) return row.status === "APPROVED" ? "again" : "decided";
      await audit(tx, { actorId: user.id, action: "expense.approve", entityType: "expense", entityId: row.id, summary: `Approved expense “${row.description}” ${formatPaise(row.amountPaise)}` });
      return "ok";
    });
    if (result === "decided") return { error: t.errors.decided };
    done();
    return { ok: true, message: result === "again" ? t.pending.already : t.pending.approvedDone };
  } catch (err) {
    return moneyError(err, t);
  }
}

export async function rejectExpense(_: FormState, formData: FormData): Promise<FormState> {
  const t = await moneyWords();
  try {
    const user = await authorize(MANAGERS);
    const parsed = z.object({ id: z.uuid(), reason: z.string().trim().min(1, t.errors.reasonNeeded).max(300, fmt(t.errors.tooLong, { max: 300 })) }).safeParse(formObject(formData));
    if (!parsed.success) return fieldState(parsed.error, t);
    const e = await prisma.expense.findUnique({ where: { id: parsed.data.id }, select: { executiveId: true } });
    if (!e) return { error: t.errors.gone };
    await assertExecutiveVisible(user, e.executiveId);
    if (!(await isScheduleApprover(user, e.executiveId))) return { error: t.errors.notApprover };
    await prisma.$transaction(async (tx) => {
      const row = await tx.expense.findUnique({ where: { id: parsed.data.id } });
      if (!row) throw new AuthorizationError(t.errors.gone);
      await assertMonthsOpen(tx, row.executiveId, [row.spentOn]);
      const res = await tx.expense.updateMany({ where: { id: row.id, status: "PENDING" }, data: { status: "REJECTED", decidedById: user.id, decidedAt: new Date(), decisionNote: parsed.data.reason } });
      if (!res.count) throw new AuthorizationError(t.errors.decided);
      await audit(tx, { actorId: user.id, action: "expense.reject", entityType: "expense", entityId: row.id, summary: `Rejected expense “${row.description}” ${formatPaise(row.amountPaise)}: ${parsed.data.reason}` });
    });
    done();
    return { ok: true, message: t.status.REJECTED };
  } catch (err) {
    return moneyError(err, t);
  }
}

/** Delete an advance or an expense (an expense: an approver, or the person who entered it while it is not approved). */
export async function deleteFinanceEntry(_: FormState, formData: FormData): Promise<FormState> {
  const t = await moneyWords();
  let to: string;
  let oldKey = null as string | null;
  try {
    const user = await authorize(MANAGERS);
    const parsed = z.object({ id: z.uuid(), kind: z.enum(["advance", "expense"]) }).safeParse(formObject(formData));
    if (!parsed.success) return { error: t.errors.gone };
    const { id, kind } = parsed.data;
    const owner = kind === "advance" ? await prisma.advance.findUnique({ where: { id }, select: { executiveId: true } }) : await prisma.expense.findUnique({ where: { id }, select: { executiveId: true } });
    if (!owner) return { error: t.errors.gone };
    await assertExecutiveVisible(user, owner.executiveId);
    to = `/finance?exec=${owner.executiveId}`;
    await prisma.$transaction(async (tx) => {
      if (kind === "advance") {
        const a = await tx.advance.findUnique({ where: { id } });
        if (!a) throw new AuthorizationError(t.errors.gone);
        await assertMonthsOpen(tx, a.executiveId, [a.receivedOn]);
        await tx.advance.delete({ where: { id } });
        await audit(tx, { actorId: user.id, action: "advance.delete", entityType: "advance", entityId: id, summary: `Deleted advance ${formatPaise(a.amountPaise)}` });
      } else {
        const e = await tx.expense.findUnique({ where: { id } });
        if (!e) throw new AuthorizationError(t.errors.gone);
        if (!((await isScheduleApprover(user, e.executiveId, tx)) || (e.createdById === user.id && e.status !== "APPROVED"))) throw new AuthorizationError(t.errors.cannotEdit);
        await assertMonthsOpen(tx, e.executiveId, [e.spentOn]);
        await tx.expense.delete({ where: { id } });
        oldKey = e.receiptKey;
        await audit(tx, { actorId: user.id, action: "expense.delete", entityType: "expense", entityId: id, summary: `Deleted expense “${e.description}” ${formatPaise(e.amountPaise)}` });
      }
    });
    if (oldKey) await removeStoredFile(oldKey);
  } catch (err) {
    return moneyError(err, t);
  }
  done();
  redirect(to);
}

// ── Staff money ─────────────────────────────────────────────

export async function saveStaffMoney(_: FormState, formData: FormData): Promise<FormState> {
  const t = await moneyWords();
  try {
    const user = await authorize(MANAGERS);
    const p = pieces(t);
    const parsed = z
      .object({ executiveId: p.uuid, who: z.string().trim(), kind: z.enum(STAFF_MONEY_KINDS, { error: t.errors.chooseOne }), amountPaise: p.amount, onDate: p.date, mode: p.mode, note: p.text(300) })
      .safeParse(formObject(formData));
    if (!parsed.success) return fieldState(parsed.error, t);
    const { who: key, ...data } = parsed.data;
    await assertExecutiveVisible(user, data.executiveId);
    const who = splitKey(key) ? whoOf(key, await moneyPeople(data.executiveId, user.role)) : null;
    if (!who) return { error: t.errors.fixFields, fieldErrors: { who: t.errors.personNotAllowed } };
    await prisma.$transaction(async (tx) => {
      await assertMonthsOpen(tx, data.executiveId, [data.onDate]);
      const row = await tx.staffMoney.create({ data: { ...data, ...who, createdById: user.id } });
      await audit(tx, { actorId: user.id, action: "staffmoney.create", entityType: "staff_money", entityId: row.id, summary: `Recorded staff money ${data.kind} ${formatPaise(data.amountPaise)}` });
    });
    done();
    return { ok: true };
  } catch (err) {
    return moneyError(err, t);
  }
}

export async function deleteStaffMoney(_: FormState, formData: FormData): Promise<FormState> {
  const t = await moneyWords();
  try {
    const user = await authorize(MANAGERS);
    const parsed = idOnly.safeParse(formObject(formData));
    if (!parsed.success) return { error: t.errors.gone };
    const row = await prisma.staffMoney.findUnique({ where: { id: parsed.data.id }, select: { executiveId: true } });
    if (!row) return { error: t.errors.gone };
    await assertExecutiveVisible(user, row.executiveId);
    await prisma.$transaction(async (tx) => {
      const r = await tx.staffMoney.findUnique({ where: { id: parsed.data.id } });
      if (!r) throw new AuthorizationError(t.errors.gone);
      if (!((await isScheduleApprover(user, r.executiveId, tx)) || r.createdById === user.id)) throw new AuthorizationError(t.errors.cannotEdit);
      await assertMonthsOpen(tx, r.executiveId, [r.onDate]);
      await tx.staffMoney.delete({ where: { id: r.id } });
      await audit(tx, { actorId: user.id, action: "staffmoney.delete", entityType: "staff_money", entityId: r.id, summary: `Deleted staff money ${r.kind} ${formatPaise(r.amountPaise)}` });
    });
    done();
    return { ok: true };
  } catch (err) {
    return moneyError(err, t);
  }
}

// ── Month closing ───────────────────────────────────────────

const MonthInput = z.object({ executiveId: z.uuid(), month: z.string() });

export async function closeMonth(_: FormState, formData: FormData): Promise<FormState> {
  const t = await moneyWords();
  try {
    const user = await authorize(MANAGERS);
    const parsed = MonthInput.safeParse(formObject(formData));
    const start = parsed.success ? monthStartOf(parsed.data.month) : null;
    if (!parsed.success || !start) return { error: t.errors.badMonth };
    const { executiveId, month } = parsed.data;
    await assertExecutiveVisible(user, executiveId);
    if (!canCloseMonth({ role: user.role, isApprover: await isScheduleApprover(user, executiveId) })) return { error: t.errors.notApprover };
    if (month > todayKey().slice(0, 7)) return { error: t.closing.notYet };
    await prisma.$transaction(async (tx) => {
      await lockMonths(tx, executiveId);
      if (await tx.monthClosing.findFirst({ where: { executiveId, month: start, reopenedAt: null }, select: { id: true } })) throw new AuthorizationError(t.errors.alreadyClosed);
      const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
      const waiting = await tx.expense.count({ where: { executiveId, status: "PENDING", spentOn: { gte: start, lt: end } } });
      if (waiting > 0) throw new AuthorizationError(fmt(t.errors.decideFirst, { n: waiting }));
      const st = await getMonthStatement(executiveId, start.getUTCFullYear(), start.getUTCMonth(), tx);
      const row = await tx.monthClosing.create({ data: { executiveId, month: start, ...closeFigures(st), closedById: user.id } });
      await audit(tx, { actorId: user.id, action: "month.close", entityType: "month_closing", entityId: row.id, summary: `Closed ${month}: closing ${formatPaise(st.closing)}`, data: { month, executiveId } });
    });
    done();
    return { ok: true };
  } catch (err) {
    return moneyError(err, t);
  }
}

/** Only the Global Administrator and an Admin; the closing row stays, with when and who opened it. */
export async function reopenMonth(_: FormState, formData: FormData): Promise<FormState> {
  const t = await moneyWords();
  try {
    const user = await authorize(["superadmin", "admin"]);
    const parsed = MonthInput.extend({ reason: z.string().trim().min(1, t.errors.reasonNeeded).max(300, fmt(t.errors.tooLong, { max: 300 })) }).safeParse(formObject(formData));
    if (!parsed.success) return fieldState(parsed.error, t);
    const { executiveId, month, reason } = parsed.data;
    const start = monthStartOf(month);
    if (!start) return { error: t.errors.badMonth };
    await assertExecutiveVisible(user, executiveId);
    await prisma.$transaction(async (tx) => {
      await lockMonths(tx, executiveId);
      const res = await tx.monthClosing.updateMany({ where: { executiveId, month: start, reopenedAt: null }, data: { reopenedAt: new Date(), reopenedById: user.id } });
      if (!res.count) throw new AuthorizationError(t.errors.notClosed);
      await audit(tx, { actorId: user.id, action: "month.reopen", entityType: "month_closing", summary: `Opened ${month} again: ${reason}`, data: { month, executiveId, reason } });
    });
    done();
    return { ok: true };
  } catch (err) {
    return moneyError(err, t);
  }
}
