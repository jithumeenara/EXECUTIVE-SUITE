"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError, MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { dateOnly, enumOf, errorState, formObject, optionalText, optionalUuid, requiredText, rupees, uuid, zodErrors, type FormState } from "@/lib/forms";
import { EXPENSE_CATEGORIES, formatPaise } from "@/lib/labels";

const AdvanceSchema = z.object({
  id: z.string().optional(),
  executiveId: uuid,
  amountPaise: rupees("Amount"),
  receivedOn: dateOnly("Date"),
  source: optionalText(120),
  note: optionalText(500),
});

const ExpenseSchema = z.object({
  id: z.string().optional(),
  executiveId: uuid,
  amountPaise: rupees("Amount"),
  spentOn: dateOnly("Date"),
  category: enumOf(EXPENSE_CATEGORIES, "category"),
  description: requiredText("Description", 200),
  paidTo: optionalText(120),
  programmeId: optionalUuid,
});

function monthOf(d: Date) {
  return d.toISOString().slice(0, 7);
}

export async function saveAdvance(_: FormState, formData: FormData): Promise<FormState> {
  let month: string;
  try {
    const user = await authorize(MANAGERS);
    const parsed = AdvanceSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, ...data } = parsed.data;
    await assertExecutiveVisible(user, data.executiveId);
    if (id) {
      const before = await prisma.advance.findUnique({ where: { id }, select: { executiveId: true } });
      if (!before) return { error: "This entry no longer exists." };
      await assertExecutiveVisible(user, before.executiveId);
    }
    month = monthOf(data.receivedOn);
    await prisma.$transaction(async (tx) => {
      if (id) {
        const res = await tx.advance.updateMany({ where: { id }, data });
        if (!res.count) throw new AuthorizationError("This entry no longer exists.");
        await audit(tx, { actorId: user.id, action: "advance.update", entityType: "advance", entityId: id, summary: `Updated advance ${formatPaise(data.amountPaise)}` });
      } else {
        const a = await tx.advance.create({ data: { ...data, createdById: user.id } });
        await audit(tx, { actorId: user.id, action: "advance.create", entityType: "advance", entityId: a.id, summary: `Recorded advance ${formatPaise(data.amountPaise)}` });
      }
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect(`/finance?month=${month}`);
}

export async function saveExpense(_: FormState, formData: FormData): Promise<FormState> {
  let month: string;
  try {
    const user = await authorize(MANAGERS);
    const parsed = ExpenseSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, ...data } = parsed.data;
    await assertExecutiveVisible(user, data.executiveId);
    if (id) {
      const before = await prisma.expense.findUnique({ where: { id }, select: { executiveId: true } });
      if (!before) return { error: "This entry no longer exists." };
      await assertExecutiveVisible(user, before.executiveId);
    }
    month = monthOf(data.spentOn);
    await prisma.$transaction(async (tx) => {
      if (id) {
        const res = await tx.expense.updateMany({ where: { id }, data });
        if (!res.count) throw new AuthorizationError("This entry no longer exists.");
        await audit(tx, { actorId: user.id, action: "expense.update", entityType: "expense", entityId: id, summary: `Updated expense “${data.description}” ${formatPaise(data.amountPaise)}` });
      } else {
        const e = await tx.expense.create({ data: { ...data, createdById: user.id } });
        await audit(tx, { actorId: user.id, action: "expense.create", entityType: "expense", entityId: e.id, summary: `Recorded expense “${data.description}” ${formatPaise(data.amountPaise)}` });
      }
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect(`/finance?month=${month}`);
}

export async function deleteFinanceEntry(formData: FormData) {
  const user = await authorize(MANAGERS);
  const { id, kind } = z.object({ id: uuid, kind: z.enum(["advance", "expense"]) }).parse(formObject(formData));
  const owner = kind === "advance" ? await prisma.advance.findUnique({ where: { id }, select: { executiveId: true } }) : await prisma.expense.findUnique({ where: { id }, select: { executiveId: true } });
  if (!owner) throw new AuthorizationError("This entry no longer exists.");
  await assertExecutiveVisible(user, owner.executiveId);
  await prisma.$transaction(async (tx) => {
    if (kind === "advance") {
      const a = await tx.advance.delete({ where: { id } });
      await audit(tx, { actorId: user.id, action: "advance.delete", entityType: "advance", entityId: id, summary: `Deleted advance ${formatPaise(a.amountPaise)}` });
    } else {
      const e = await tx.expense.delete({ where: { id } });
      await audit(tx, { actorId: user.id, action: "expense.delete", entityType: "expense", entityId: id, summary: `Deleted expense “${e.description}” ${formatPaise(e.amountPaise)}` });
    }
  });
  revalidatePath("/", "layout");
  redirect("/finance");
}
