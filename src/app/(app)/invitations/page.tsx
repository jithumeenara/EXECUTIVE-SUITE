import type { Metadata } from "next";
import Link from "next/link";
import { Mail } from "lucide-react";
import { Badge, ButtonLink, Card, Chips, EmptyState, PageHeader } from "@/components/ui";
import { canManage, executiveFilter, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { INVITATION_STATUS, OPEN_STATUSES, REPLY_URGENCY, inviter, replyUrgency } from "@/lib/invitations";
import { formatTime, toInputDate, todayKey } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate, shortDay } from "@/i18n/dates";
import type { Prisma } from "@/generated/prisma/client";
import { linkedWhere } from "@/server/programme-privacy";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).invitations.title };
}

const VIEWS = {
  open: { where: { status: { in: OPEN_STATUSES } } },
  reply: { where: { status: { in: ["ACCEPTED", "DECLINED"] }, repliedAt: null } },
  accepted: { where: { status: "ACCEPTED" } },
  declined: { where: { status: "DECLINED" } },
  all: { where: {} },
} satisfies Record<string, { where: Prisma.EventInvitationWhereInput }>;
type View = keyof typeof VIEWS;

export default async function InvitationsPage({ searchParams }: PageProps<"/invitations">) {
  const [user, dict, locale] = await Promise.all([requireUser(), getDictionary(), getLocale()]);
  const t = dict.invitations;
  const manage = canManage(user);
  const sp = await searchParams;
  const view: View = typeof sp.view === "string" && sp.view in VIEWS ? (sp.view as View) : "open";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  // An invitation now on the schedule as a private programme this person was not given is left out.
  const scope = { ...(await executiveFilter(user)), AND: [linkedWhere(user)] } satisfies Prisma.EventInvitationWhereInput;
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
        title={t.title}
        description={t.desc}
        add={manage && { href: "/invitations/new", label: t.add }}
      />
      <div className="mb-4 space-y-3">
        <Chips items={(Object.keys(VIEWS) as View[]).map((v, i) => ({ href: `/invitations?view=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}`, label: t.view[v], active: v === view, count: counts[i] }))} />
        <form role="search">
          <input type="hidden" name="view" value={view} />
          <label htmlFor="inv-q" className="sr-only">
            {t.list.searchLabel}
          </label>
          <input
            id="inv-q"
            name="q"
            defaultValue={q}
            placeholder={t.list.searchPlaceholder}
            className="h-11 w-full rounded-lg border border-line-strong bg-surface px-3 focus:border-brand-600 focus:outline-none sm:max-w-md"
          />
        </form>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          title={q ? t.list.noMatch : view === "open" ? t.list.noOpen : t.list.nothing}
          description={manage && view === "open" && !q ? t.list.emptyHint : undefined}
          action={manage && <ButtonLink href="/invitations/new">{t.add}</ButtonLink>}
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
                      {showExecutive ? fmt(t.list.forExecutive, { name: r.executive.name }) : ""}
                    </p>
                    <p className="mt-0.5 text-sm">
                      {r.eventStart ? (
                        <span className="tabular-nums">
                          {shortDay(r.eventStart, locale)}, {formatTime(r.eventStart)}
                        </span>
                      ) : (
                        <span className="text-muted">{t.list.dateNotFixed}</span>
                      )}
                      {(r.venue?.name ?? r.place) && <span className="text-muted"> · {r.venue?.name ?? r.place}</span>}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <Badge tone={st.tone}>{t.status[r.status]}</Badge>
                      {urgency && <Badge tone={REPLY_URGENCY[urgency].tone}>{t.urgency[urgency]}</Badge>}
                      {r.replyBy && !r.repliedAt && <span className="text-xs text-muted">{fmt(t.list.replyBy, { date: shortDate(r.replyBy, locale) })}</span>}
                      {r.repliedAt && <span className="text-xs text-muted">{t.list.replySent}</span>}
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
