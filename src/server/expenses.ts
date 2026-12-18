import "server-only";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { AuthorizationError, assertExecutiveVisible, type CurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { fullWhere } from "@/server/programme-privacy";
import { parseDateKey } from "@/lib/time";
import type { FormState } from "@/lib/forms";
import { EXPENSE_CATEGORIES, PAYMENT_MODES, formatPaise } from "@/lib/labels";
import { monthKeyOfDate } from "@/lib/month-close";
import { parsePaise } from "@/lib/money-input";
import { getDictionary } from "@/i18n/server";
import { fmt } from "@/i18n";
import { UploadRejected, prepareUpload, removeStoredFile, storeFile, type PreparedFile } from "@/server/attachments";
import { isScheduleApprover } from "@/server/change-requests";
import { assertMonthsOpen } from "@/server/finance";

export type MoneyWords = Awaited<ReturnType<typeof getDictionary>>["money"];

export async function moneyWords(): Promise<MoneyWords> {
  return (await getDictionary()).money;
}

/** A thrown error as the short message of a form, in the person's language. Redirects pass through. */
export function moneyError(err: unknown, t: MoneyWords): FormState {
  if (err && typeof err === "object" && "digest" in err) throw err;
  if (err instanceof UploadRejected) return { error: /larger than 5 MB/.test(err.message) ? t.bill.tooBig : err.message, fieldErrors: { receipt: err.message } };
  if (err instanceof AuthorizationError) return { error: err.message };
  console.error(err);
  return { error: t.errors.wrong };
}

export function fieldState(error: z.ZodError, t: MoneyWords): FormState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return { error: t.errors.fixFields, fieldErrors };
}

/** Zod pieces with messages in the person's language. */
export function pieces(t: MoneyWords) {
  const e = t.errors;
  return {
    id: z.uuid(e.gone).optional().or(z.literal("").transform(() => undefined)),
    uuid: z.uuid(e.chooseOne),
    amount: z.string().transform((v, ctx) => {
      const p = parsePaise(v);
      if (p === null) {
        ctx.addIssue({ code: "custom", message: e.amount });
        return z.NEVER;
      }
      return p;
    }),
    date: z.string().transform((v, ctx) => {
      const d = parseDateKey(v);
      if (!d) {
        ctx.addIssue({ code: "custom", message: e.date });
        return z.NEVER;
      }
      return d;
    }),
    mode: z.enum(PAYMENT_MODES, { error: e.chooseOne }),
    category: z.enum(EXPENSE_CATEGORIES, { error: e.chooseOne }),
    text: (max: number) =>
      z
        .string()
        .optional()
        .transform((v) => (v ?? "").trim())
        .pipe(z.string().max(max, fmt(e.tooLong, { max })))
        .transform((v) => (v === "" ? null : v)),
    required: (max: number) => z.string().trim().min(1, e.what).max(max, fmt(e.tooLong, { max })),
  };
}

/** "u:<id>" / "d:<id>" typed in a form, split in the two columns (the caller checks the person is allowed). */
export function splitKey(key: string): { userId: string | null; driverId: string | null } | null {
  const m = /^([ud]):([0-9a-f-]{36})$/i.exec(key.trim());
  if (!m) return null;
  return m[1].toLowerCase() === "u" ? { userId: m[2], driverId: null } : { userId: null, driverId: m[2] };
}

export function receiptFile(formData: FormData): File | null {
  const f = formData.get("receipt");
  return f instanceof File && f.size > 0 ? f : null;
}

export interface ExpenseInput {
  id?: string;
  executiveId: string;
  amountPaise: number;
  spentOn: Date;
  category: (typeof EXPENSE_CATEGORIES)[number];
  description: string;
  paidTo: string | null;
  programmeId: string | null;
  mode: (typeof PAYMENT_MODES)[number];
  spentBy: { userId: string | null; driverId: string | null };
}

/**
 * Adds or changes one expense, the one place for the office form and "My money".
 * - An expense entered by an approver (Global Admin, Admin, the executive's Primary PA) counts at once;
 *   anybody else's waits (PENDING) until it is approved. Changing an expense you may not approve sends it back to waiting.
 * - Only an approver, or the person who entered it while it is not yet approved, may change it.
 * - The month of the old and the new date must be open (checked under a lock inside the transaction).
 * - The bill is stored first and removed again if the save fails; the old bill goes only after the commit.
 */
export async function saveExpenseEntry(user: CurrentUser, input: ExpenseInput, file: File | null, removeBill: boolean, t: MoneyWords): Promise<{ month: string; counted: boolean }> {
  let existing: { executiveId: string } | null = null;
  if (input.id) {
    existing = await prisma.expense.findUnique({ where: { id: input.id }, select: { executiveId: true } });
    if (!existing) throw new AuthorizationError(t.errors.gone);
    await assertExecutiveVisible(user, existing.executiveId);
  }
  const executiveId = existing?.executiveId ?? input.executiveId;
  await assertExecutiveVisible(user, executiveId);

  const prepared: PreparedFile | null = file ? await prepareUpload(file) : null;
  const newKey = prepared ? await storeFile(prepared) : null;
  let oldKey = null as string | null;
  try {
    const counted = await prisma.$transaction(async (tx) => {
      const approver = await isScheduleApprover(user, executiveId, tx);
      const before = input.id ? await tx.expense.findUnique({ where: { id: input.id } }) : null;
      if (input.id && (!before || before.executiveId !== executiveId)) throw new AuthorizationError(t.errors.gone);
      if (before && !(approver || (before.createdById === user.id && before.status !== "APPROVED"))) throw new AuthorizationError(t.errors.cannotEdit);
      await assertMonthsOpen(tx, executiveId, [before?.spentOn, input.spentOn]);
      if (input.programmeId && !(await tx.programme.findFirst({ where: { id: input.programmeId, executiveId, ...fullWhere(user) }, select: { id: true } }))) throw new AuthorizationError(t.errors.chooseOne);

      const bill = prepared && newKey ? { receiptKey: newKey, receiptName: prepared.fileName, receiptType: prepared.contentType, receiptBytes: prepared.bytes.length } : removeBill ? { receiptKey: null, receiptName: null, receiptType: null, receiptBytes: null } : {};
      const fields = {
        amountPaise: input.amountPaise,
        spentOn: input.spentOn,
        category: input.category,
        description: input.description,
        paidTo: input.paidTo,
        programmeId: input.programmeId,
        mode: input.mode,
        spentByUserId: input.spentBy.userId,
        spentByDriverId: input.spentBy.driverId,
        ...bill,
      };
      const summary = (verb: string, status: string) => `${verb} expense “${input.description}” ${formatPaise(input.amountPaise)} (${status})`;
      if (before) {
        oldKey = "receiptKey" in bill ? before.receiptKey : null;
        const status = approver ? before.status : "PENDING";
        const res = await tx.expense.updateMany({
          where: { id: before.id, status: before.status },
          data: { ...fields, status, ...(status === "PENDING" ? { decidedById: null, decidedAt: null, decisionNote: null } : {}) },
        });
        if (!res.count) throw new AuthorizationError(t.errors.decided);
        await audit(tx, { actorId: user.id, action: "expense.update", entityType: "expense", entityId: before.id, summary: summary("Updated", status.toLowerCase()), data: { bill: "receiptKey" in bill ? (bill.receiptKey ? "changed" : "removed") : "same" } });
        return status === "APPROVED";
      }
      const status = approver ? "APPROVED" : "PENDING";
      const e = await tx.expense.create({ data: { executiveId, ...fields, status, ...(approver ? { decidedById: user.id, decidedAt: new Date() } : {}), createdById: user.id } });
      await audit(tx, { actorId: user.id, action: "expense.create", entityType: "expense", entityId: e.id, summary: summary("Recorded", status.toLowerCase()), data: { bill: bill && "receiptKey" in bill && bill.receiptKey ? "added" : "none" } });
      return approver;
    });
    if (oldKey) await removeStoredFile(oldKey);
    return { month: monthKeyOfDate(input.spentOn), counted };
  } catch (err) {
    if (newKey) await removeStoredFile(newKey);
    throw err;
  }
}
