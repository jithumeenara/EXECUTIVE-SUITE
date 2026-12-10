import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, CardBody, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { fromStored } from "@/lib/change-requests";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/time";
import { approvableExecutiveIds, describeSlot } from "@/server/change-requests";

export const metadata: Metadata = { title: "Changes to approve" };

// Every pending change to a confirmed programme the user may see. Decisions are made on the programme page,
// where the day's clash check is shown next to the proposal.
export default async function ChangeRequestsPage() {
  const user = await requireUser(MANAGERS);
  const [visible, approvable] = await Promise.all([visibleExecutiveIds(user), approvableExecutiveIds(user)]);
  const rows = await prisma.programmeChangeRequest.findMany({
    where: { status: "PENDING", ...(visible === null ? {} : { programme: { executiveId: { in: visible } } }) },
    include: { programme: { select: { id: true, title: true, executiveId: true, executive: { select: { name: true } } } }, requestedBy: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  const mayDecide = (executiveId: string, requestedById: string) => requestedById !== user.id && (approvable === null || approvable.includes(executiveId));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Changes to approve" description="New times and cancellations of confirmed programmes. Nothing changes until someone approves." back={{ href: "/programmes", label: "Programmes" }} />
      <Card>
        <CardBody>
          {rows.length === 0 ? (
            <EmptyState title="Nothing waiting" description="Requests appear here when a PA changes the time, venue or status of a confirmed programme." />
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((r) => {
                const proposed = r.kind === "RESCHEDULE" ? fromStored(r.proposed) : null;
                const decide = mayDecide(r.programme.executiveId, r.requestedById);
                return (
                  <li key={r.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 text-sm">
                      <Link href={`/programmes/${r.programme.id}`} className="font-semibold hover:underline">
                        {r.programme.title}
                      </Link>
                      <p>{r.kind === "CANCEL" ? "Cancel the programme" : proposed ? `New time: ${describeSlot(proposed)}` : "New time or venue"}</p>
                      <p className="text-muted">Reason: {r.reason}</p>
                      <p className="text-muted">
                        {r.requestedBy.name}, {formatDateTime(r.createdAt)} · {r.programme.executive.name}
                      </p>
                    </div>
                    <Badge tone={decide ? "warning" : "neutral"}>{decide ? "For you to decide" : r.requestedById === user.id ? "Your request" : "Waiting"}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
