import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, MapPin, Plus } from "lucide-react";
import { Badge, ButtonLink, Card, Chips, EmptyState, PageHeader } from "@/components/ui";
import { canManage, executiveFilter, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { formatLongDay, formatTime, istDateKey, istDayRange, todayKey } from "@/lib/time";
import type { Prisma } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Programmes" };

const VIEWS = { upcoming: "Upcoming", today: "Today", past: "Past", cancelled: "Cancelled / postponed", all: "All" } as const;
type View = keyof typeof VIEWS;

export default async function ProgrammesPage({ searchParams }: PageProps<"/programmes">) {
  const user = await requireUser();
  const sp = await searchParams;
  const view: View = typeof sp.view === "string" && sp.view in VIEWS ? (sp.view as View) : "upcoming";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const today = istDayRange(todayKey());
  const scope = await executiveFilter(user);

  const where: Prisma.ProgrammeWhereInput = {
    ...scope,
    ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { venue: { name: { contains: q, mode: "insensitive" } } }] } : {}),
    ...(view === "upcoming" ? { officialStart: { gte: today.start }, status: { notIn: ["CANCELLED", "POSTPONED"] } } : {}),
    ...(view === "today" ? { officialStart: { gte: today.start, lt: today.end } } : {}),
    ...(view === "past" ? { officialStart: { lt: today.start } } : {}),
    ...(view === "cancelled" ? { status: { in: ["CANCELLED", "POSTPONED"] } } : {}),
  };
  const programmes = await prisma.programme.findMany({
    where,
    include: { venue: { select: { name: true } }, executive: { select: { name: true } } },
    orderBy: { officialStart: view === "past" ? "desc" : "asc" },
    take: 200,
  });
  const multiExec = new Set(programmes.map((p) => p.executiveId)).size > 1;

  // Group by IST day for easy scanning on a phone.
  const groups = new Map<string, typeof programmes>();
  for (const p of programmes) {
    const k = istDateKey(p.officialStart);
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }

  return (
    <>
      <PageHeader
        title="Programmes"
        description="Official engagements with their times, venues and status."
        actions={
          canManage(user) && (
            <ButtonLink href="/programmes/new">
              <Plus className="size-4" aria-hidden="true" /> New programme
            </ButtonLink>
          )
        }
      />
      <form role="search" className="mb-3">
        <input type="hidden" name="view" value={view} />
        <label htmlFor="prog-q" className="sr-only">
          Search programmes
        </label>
        <input
          id="prog-q"
          name="q"
          defaultValue={q}
          placeholder="Search by title or venue"
          className="h-11 w-full rounded-lg border border-line-strong bg-surface px-3 focus:border-brand-600 focus:outline-none sm:max-w-md"
        />
      </form>
      <Chips items={(Object.keys(VIEWS) as View[]).map((v) => ({ href: `/programmes?view=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}`, label: VIEWS[v], active: v === view }))} />

      {programmes.length === 0 ? (
        <EmptyState
          title="No programmes here"
          description={view === "upcoming" ? "Nothing scheduled from today onwards." : undefined}
          action={canManage(user) && <ButtonLink href="/programmes/new">New programme</ButtonLink>}
        />
      ) : (
        <div className="space-y-5">
          {[...groups.entries()].map(([day, items]) => (
            <section key={day} aria-label={formatLongDay(items[0].officialStart)}>
              <h2 className="mb-2 text-sm font-semibold text-muted">{formatLongDay(items[0].officialStart)}</h2>
              <Card>
                <ul className="divide-y divide-line">
                  {items.map((p) => {
                    const st = PROGRAMME_STATUS[p.status];
                    return (
                      <li key={p.id}>
                        <Link href={`/programmes/${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas sm:px-5">
                          <div className="w-14 shrink-0 font-bold tabular-nums">{formatTime(p.officialStart)}</div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold">{p.title}</p>
                            <p className="flex items-center gap-1 truncate text-sm text-muted">
                              <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                              {p.venue?.name ?? "No venue"}
                              {multiExec && ` · ${p.executive.name}`}
                            </p>
                          </div>
                          <Badge tone={st.tone}>{st.label}</Badge>
                          <ChevronRight className="hidden size-5 text-muted sm:block" aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
