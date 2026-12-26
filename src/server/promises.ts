import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { refuse, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { loginId, type Doer } from "@/server/alert-settle";
import { audit } from "@/server/audit";

// How a promise ends (owner, 26 Dec 2026; DECISIONS 74): its work is finished (by itself), it was done
// without a work (somebody says what was done), or it cannot be done (somebody says why).

type Tx = Prisma.TransactionClient;
const FINISHED = ["finished", "billPassed"];
export const isFinished = (mark: string | null | undefined) => FINISHED.includes(mark ?? "");
export const PROMISE_NOTE_MAX = 500;

/** The file of a work moved, or the work was taken off: its promises follow. The work is locked. */
export async function promisesFollow(tx: Tx, workId: string, finished: boolean, d: Doer): Promise<void> {
  const rows = await tx.todo.findMany({ where: { workId, ...(finished ? { doneAt: null } : { outcome: "work" }) }, select: { id: true, text: true } });
  for (const p of rows) {
    await tx.todo.update({ where: { id: p.id }, data: finished ? { doneAt: new Date(), doneById: loginId(d), outcome: "work", outcomeNote: null } : { doneAt: null, doneById: null, outcome: null } });
    await audit(tx, d.actor, d.via, { action: finished ? "todo.fulfilled" : "todo.undone", entityType: "todo", entityId: p.id, summary: `${finished ? "Promise kept, its work is finished" : "Promise open again, its work is not finished"}: ${p.text}`.slice(0, 500) });
  }
}

const lock = async (tx: Tx, id: string) => {
  await tx.$queryRaw`SELECT "id" FROM "todos" WHERE "id" = ${id}::uuid FOR UPDATE`;
  return tx.todo.findUnique({ where: { id }, select: { text: true, programmeId: true, doneAt: true, outcome: true, outcomeNote: true, work: { select: { removedAt: true, moves: { orderBy: [{ onDay: "desc" }, { createdAt: "desc" }], take: 1, select: { stage: { select: { mark: true } } } } } } } });
};

/** "Done without a work" or "cannot be done", with its words. A second tap finds it closed the same way. */
export async function closePromise(tx: Tx, by: CurrentUser, id: string, how: "done" | "cannot", note: string): Promise<ActionResult> {
  const p = await lock(tx, id);
  if (!p) return refuse("gone");
  if (p.doneAt) return p.outcome === how ? { ok: true } : refuse("todoClosed");
  // Handed to a work: the work says how it goes.
  if (p.work && !p.work.removedAt) return refuse("todoHasWork");
  await tx.todo.update({ where: { id }, data: { doneAt: new Date(), doneById: by.id, outcome: how, outcomeNote: note } });
  await audit(tx, actorOf(by), "app", { action: how === "done" ? "todo.done" : "todo.cannot", entityType: "todo", entityId: id, summary: `${how === "done" ? "Done without a work" : "Cannot be done"}: ${p.text}`.slice(0, 500), after: how === "done" ? { did: note } : { reason: note } });
  return { ok: true, say: "saved" };
}

/** Ticks something done, or opens it again. A promise is not ticked: it ends in one of the three ways above. */
export async function tickPromise(tx: Tx, by: CurrentUser, id: string, done: boolean): Promise<ActionResult> {
  const p = await lock(tx, id);
  if (!p) return refuse("gone");
  if ((p.doneAt !== null) === done) return { ok: true };
  const live = p.work && !p.work.removedAt ? p.work : null;
  if (done && live) return refuse("todoHasWork");
  if (done && p.programmeId) return refuse("todoHow");
  if (!done && live && isFinished(live.moves[0]?.stage.mark)) return refuse("todoByWork");
  await tx.todo.update({ where: { id }, data: done ? { doneAt: new Date(), doneById: by.id } : { doneAt: null, doneById: null, outcome: null, outcomeNote: null } });
  await audit(tx, actorOf(by), "app", {
    action: done ? "todo.done" : "todo.undone",
    entityType: "todo",
    entityId: id,
    summary: `${done ? "Done" : "Open again"}: ${p.text}`.slice(0, 500),
    // The reason given before stays in the history.
    before: !done && p.outcomeNote ? (p.outcome === "cannot" ? { reason: p.outcomeNote } : { did: p.outcomeNote }) : undefined,
  });
  return { ok: true, say: done ? "done" : undefined };
}
