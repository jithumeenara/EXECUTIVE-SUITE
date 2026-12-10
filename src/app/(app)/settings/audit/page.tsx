import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: PageProps<"/settings/audit">) {
  await requireUser(USER_MANAGERS);
  const sp = await searchParams;
  const type = typeof sp.type === "string" ? sp.type.slice(0, 40) : "";
  const entries = await prisma.auditLog.findMany({
    where: type ? { entityType: type } : {},
    include: { actor: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  const types = ["programme", "journey", "task", "venue", "advance", "expense", "executive", "user", "setting"];
  return (
    <>
      <PageHeader title="Audit log" description="Append-only record of changes. Entries cannot be edited or deleted by the app." back={{ href: "/settings", label: "Settings" }} />
      <form className="mb-4 flex gap-2">
        <label htmlFor="type" className="sr-only">
          Filter by type
        </label>
        <select id="type" name="type" defaultValue={type} className="h-10 rounded-lg border border-line-strong bg-surface px-3">
          <option value="">All types</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button type="submit" className="h-10 rounded-lg border border-line-strong bg-surface px-3 font-semibold">
          Filter
        </button>
      </form>
      <Card>
        <ul className="divide-y divide-line">
          {entries.length === 0 && <li className="p-5 text-sm text-muted">No entries.</li>}
          {entries.map((e) => (
            <li key={e.id} className="px-4 py-3 sm:px-5">
              <p className="text-sm font-semibold">{e.summary}</p>
              <p className="text-xs text-muted">
                {formatDateTime(e.createdAt)} · {e.actor?.name ?? "System"} · {e.action}
                {e.ipAddress ? ` · ${e.ipAddress}` : ""}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
