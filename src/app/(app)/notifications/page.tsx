import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import Link from "next/link";
import { OctagonAlert, ShieldAlert, Info } from "lucide-react";
import { CallButton } from "@/components/call-buttons";
import { Badge, Card, CardBody, EmptyState, PageHeader, buttonClass, cn } from "@/components/ui";
import { EVERYONE, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { segmentPhone } from "@/lib/field-crypto";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/time";
import { STAFF_KINDS } from "@/server/staff-view";
import { markAllNotificationsRead, markNotificationRead } from "./actions";

export const metadata: Metadata = { title: "Notifications" };

const FILTERS = { all: "All", unread: "Unread", critical: "Critical" } as const;
type Filter = keyof typeof FILTERS;

const ICON = { critical: OctagonAlert, warning: ShieldAlert, info: Info } as const;
const TONE = { critical: "text-brand-700 bg-brand-50", warning: "text-warning-600 bg-warning-50", info: "text-info-600 bg-info-50" } as const;

// Kept safe: only same-site links are followed from a notification.
const safeHref = (href: string | null) => (href && href.startsWith("/") && !href.startsWith("//") ? href : null);

const JOURNEY_HREF = /^\/travel\/([0-9a-f-]{36})(?:#leg-([0-9a-f-]{36}))?$/;

/**
 * "Your car is here" cards do not store the driver's phone (it is sealed at rest). The phone is
 * read from the trip when the page is shown, for trips this person may still see.
 */
async function driverCalls(user: Awaited<ReturnType<typeof requireUser>>, items: { id: string; kind: string; href: string | null }[]) {
  const out = new Map<string, { name: string; phone: string }>();
  const cards = items.flatMap((n) => {
    const m = n.kind === "pickup.driver_arrived" && n.href ? JOURNEY_HREF.exec(n.href) : null;
    return m ? [{ id: n.id, journeyId: m[1], legId: m[2] ?? null }] : [];
  });
  if (cards.length === 0) return out;
  const visible = await visibleExecutiveIds(user);
  const legs = await prisma.journeySegment.findMany({
    where: { journeyId: { in: cards.map((c) => c.journeyId) }, pickupStatus: "DRIVER_ARRIVED", ...(visible === null ? {} : { journey: { executiveId: { in: visible } } }) },
    orderBy: { position: "asc" },
  });
  for (const c of cards) {
    // The leg named in the card; older cards name only the trip.
    const leg = c.legId ? legs.find((l) => l.id === c.legId && l.journeyId === c.journeyId) : legs.find((l) => l.journeyId === c.journeyId);
    const phone = leg ? segmentPhone(leg) : null;
    if (leg && phone) out.set(c.id, { name: leg.driverName || "driver", phone });
  }
  return out;
}

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const user = await requireUser(EVERYONE);
  const sp = await searchParams;
  const filter: Filter = typeof sp.show === "string" && sp.show in FILTERS ? (sp.show as Filter) : "all";
  // A staff login sees its tasks and sign-in notices only: cards from a time when the same login
  // worked as a PA may name programmes on days it may no longer see.
  const mine = user.staff ? { userId: user.id, OR: STAFF_KINDS } : { userId: user.id };
  const where = { ...mine, ...(filter === "unread" ? { readAt: null } : {}), ...(filter === "critical" ? { severity: "critical" } : {}) };
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.notification.count({ where: { ...mine, readAt: null } }),
  ]);
  const drivers = user.staff ? new Map<string, { name: string; phone: string }>() : await driverCalls(user, items);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Notifications"
        description={unread ? `${unread} unread` : "All caught up"}
        actions={
          unread > 0 ? (
            <LockForm action={markAllNotificationsRead}>
              <button type="submit" className={buttonClass("secondary")}>
                Mark all as read
              </button>
            </LockForm>
          ) : undefined
        }
      />
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-2">
        {(Object.keys(FILTERS) as Filter[]).map((f) => (
          <Link key={f} href={f === "all" ? "/notifications" : `/notifications?show=${f}`} aria-current={f === filter ? "page" : undefined} className={cn("rounded-full border px-4 py-2 text-sm font-semibold", f === filter ? "border-ink bg-ink text-surface" : "border-line bg-surface text-ink-soft")}>
            {FILTERS[f]}
          </Link>
        ))}
      </nav>
      <Card>
        <CardBody>
          {items.length === 0 ? (
            <EmptyState title="No notifications" description="Security alerts and, later, schedule alerts appear here." />
          ) : (
            <ul className="divide-y divide-line">
              {items.map((n) => {
                const sev = (n.severity in ICON ? n.severity : "info") as keyof typeof ICON;
                const Icon = ICON[sev];
                const href = safeHref(n.href);
                return (
                  <li key={n.id} className={cn("flex gap-3 py-3", !n.readAt && "font-medium")}>
                    <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-full", TONE[sev])}>
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{n.title}</p>
                        {!n.readAt && <Badge tone="brand">New</Badge>}
                      </div>
                      <p className="mt-0.5 whitespace-pre-line text-sm font-normal text-ink-soft">{n.body}</p>
                      {drivers.get(n.id) && (
                        <CallButton phone={drivers.get(n.id)!.phone} className="mt-2">
                          Call {drivers.get(n.id)!.name}
                        </CallButton>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                        <span>{formatDateTime(n.createdAt)}</span>
                        {href && (
                          <Link href={href} className="font-semibold text-brand-700 hover:underline">
                            Open
                          </Link>
                        )}
                        {!n.readAt && (
                          <LockForm action={markNotificationRead}>
                            <input type="hidden" name="id" value={n.id} />
                            <button type="submit" className="font-semibold text-ink-soft hover:text-ink">
                              Mark as read
                            </button>
                          </LockForm>
                        )}
                      </div>
                    </div>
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
