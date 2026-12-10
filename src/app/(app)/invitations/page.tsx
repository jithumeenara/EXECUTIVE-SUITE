import type { Metadata } from "next";
import Link from "next/link";
import { Mail, Plus } from "lucide-react";
import { Badge, ButtonLink, Card, Chips, EmptyState, PageHeader } from "@/components/ui";
import { canManage, executiveFilter, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { INVITATION_STATUS, OPEN_STATUSES, REPLY_URGENCY, inviter, replyUrgency } from "@/lib/invitations";
import { formatDate, formatDay, formatTime, toInputDate, todayKey } from "@/lib/time";
import type { Prisma } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Invitations" };

const VIEWS = {
  open: { label: "Open", where: { status: { in: OPEN_STATUSES } } },
  reply: { label: "Reply not sent", where: { status: { in: ["ACCEPTED", "DECLINED"] }, repliedAt: null } },
  accepted: { label: "Accepted", where: { status: "ACCEPTED" } },
  declined: { label: "Declined", where: { status: "DECLINED" } },
  all: { label: "All", where: {} },
} satisfies Record<string, { label: string; where: Prisma.EventInvitationWhereInput }>;
type View = keyof typeof VIEWS;

export default async function InvitationsPage({ searchParams }: PageProps<"/invitations">) {
  const user = await requireUser();
  const manage = canManage(user);
  const sp = await searchParams;
  const view: View = typeof sp.view === "string" && sp.view in VIEWS ? (sp.view as View) : "open";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const scope = await executiveFilter(user);
  const search: Prisma.EventInvitationWhereInput = q
    ? { OR: ["eventTitle", "fromName", "organisation", "reference", "place"].map((f) => ({ [f]: { contains: q, mode: "insensitive" } })) }
    : {};

  const [rows, counts] = await Promise.all([
    prisma.eventInvitation.findMany({
      where: { ...scope, ...VIEWS[view].where, ...search },
      include: { venue: { select: { name: true } }, executive: { select: { name: true } } },
      orderBy: view === "open" || view === "reply" ? [{ replyBy: { sort: "asc", nulls: "last" } }, { eventStart: { sort: "asc", nulls: "last" } }] : [{ receivedOn: "desc" }, { createdAt: "desc" }],
      take: 300,
    }),
    Promise.all((Object.keys(VIEWS) as View[]).map((v) => prisma.eventInvitation.count({ where: { ...scope, ...VIEWS[v].where } }))),
  ]);
  const today = todayKey();
  const showExecutive = new Set(rows.map((r) => r.executiveId)).size > 1;

  return (
    <>
      <PageHeader
        title="Invitations"
        description="Invitation register: what came in, the decision and the reply to the organisers."
        actions={
          manage && (
            <ButtonLink href="/invitations/new">
              <Plus className="size-4" aria-hidden="true" /> Add invitation
            </ButtonLink>
          )
        }
      />
      <div className="mb-4 space-y-3">
        <Chips items={(Object.keys(VIEWS) as View[]).map((v, i) => ({ href: `/invitations?view=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}`, label: VIEWS[v].label, active: v === view, count: counts[i] }))} />
        <form role="search">
          <input type="hidden" name="view" value={view} />
          <label htmlFor="inv-q" className="sr-only">
            Search invitations
          </label>
          <input
            id="inv-q"
            name="q"
            defaultValue={q}
            placeholder="Search by event, organiser, place or letter number"
            className="h-11 w-full rounded-lg border border-line-strong bg-surface px-3 focus:border-brand-600 focus:outline-none sm:max-w-md"
          />
        </form>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          title={q ? "No invitations match your search" : view === "open" ? "No open invitations" : "Nothing here"}
          description={manage && view === "open" && !q ? "Register each invitation when it arrives, so the decision and the reply are not missed." : undefined}
          action={manage && <ButtonLink href="/invitations/new">Add invitation</ButtonLink>}
        />
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {rows.map((r) => {
              const st = INVITATION_STATUS[r.status];
              const urgency = replyUrgency({ status: r.status, replyBy: r.replyBy ? toInputDate(r.replyBy) : null, replied: Boolean(r.repliedAt) }, today);
              return (
                <li key={r.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                  <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
                    <Mail className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/invitations/${r.id}`} className="font-semibold break-words hover:underline">
                      {r.eventTitle}
                    </Link>
                    <p className="text-sm text-muted break-words">
                      {inviter(r)}
                      {showExecutive ? ` · for ${r.executive.name}` : ""}
                    </p>
                    <p className="mt-0.5 text-sm">
                      {r.eventStart ? (
                        <span className="tabular-nums">
                          {formatDay(r.eventStart)}, {formatTime(r.eventStart)}
                        </span>
                      ) : (
                        <span className="text-muted">Date not fixed</span>
                      )}
                      {(r.venue?.name ?? r.place) && <span className="text-muted"> · {r.venue?.name ?? r.place}</span>}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <Badge tone={st.tone}>{st.label}</Badge>
                      {urgency && <Badge tone={REPLY_URGENCY[urgency].tone}>{REPLY_URGENCY[urgency].label}</Badge>}
                      {r.replyBy && !r.repliedAt && <span className="text-xs text-muted">Reply by {formatDate(r.replyBy)}</span>}
                      {r.repliedAt && <span className="text-xs text-muted">Reply sent</span>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
