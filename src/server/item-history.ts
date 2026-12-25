import "server-only";
import { prisma } from "@/lib/db";

const PAGE = 50;

/** Every change of one programme or work, and of its promises, newest first. */
export async function itemHistory(type: "programme" | "work", id: string, before: Date | null) {
  const todos = await prisma.todo.findMany({ where: type === "programme" ? { programmeId: id } : { workId: id }, select: { id: true, text: true } });
  const rows = await prisma.auditLog.findMany({
    where: {
      OR: [{ entityType: type, entityId: id }, ...(todos.length ? [{ entityType: "todo", entityId: { in: todos.map((x) => x.id) } }] : [])],
      ...(before ? { createdAt: { lt: before } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: PAGE + 1,
    select: { id: true, createdAt: true, actorKind: true, actorId: true, actorName: true, channel: true, action: true, entityType: true, entityId: true, before: true, after: true },
  });
  const text = new Map(todos.map((x) => [x.id, x.text]));
  return { rows: rows.slice(0, PAGE).map((r) => ({ ...r, about: r.entityType === "todo" ? (text.get(r.entityId ?? "") ?? null) : null })), more: rows.length > PAGE };
}
