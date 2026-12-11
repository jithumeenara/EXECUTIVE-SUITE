import "server-only";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

export type Tx = Prisma.TransactionClient | typeof prisma;

/** Writes one append-only audit entry. Call it inside the same transaction as the change. */
export async function audit(
  tx: Tx,
  entry: {
    actorId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    summary: string;
    data?: Prisma.InputJsonValue;
  },
) {
  let ipAddress: string | null = null;
  try {
    const h = await headers();
    ipAddress = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  } catch {
    // Outside a request (scripts, tests): no IP.
  }
  await tx.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      summary: entry.summary.slice(0, 500),
      data: entry.data,
      ipAddress,
    },
  });
}
