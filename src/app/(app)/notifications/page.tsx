import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import Link from "next/link";
import { OctagonAlert, ShieldAlert, Info } from "lucide-react";
import { CallButton } from "@/components/call-buttons";
import { Badge, Card, CardBody, EmptyState, PageHeader, buttonClass, cn } from "@/components/ui";
import { EVERYONE, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { segmentPhone } from "@/lib/field-crypto";
import { prisma } from "@/lib/db";
import { journeyWhere } from "@/server/programme-privacy";
import { formatTime } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate } from "@/i18n/dates";
import { STAFF_KINDS } from "@/server/staff-view";
import { sameSiteHref } from "@/lib/safe-href";
import { markAllNotificationsRead, markNotificationRead, openNotification } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).notices.title };
}

// New: not read yet (what the list is for). Critical: not read yet and critical. Earlier: read in the
// last 30 days. A notice leaves the list once opened or marked as read, so it never piles up; older
// read ones are kept (nothing is deleted) but no longer listed.
const FILTERS = ["new", "critical", "read"] as const;
type Filter = (typeof FILTERS)[number];
const EARLIER_DAYS = 30;
const earlierSince = () => new Date(Date.now() - EARLIER_DAYS * 86_400_000);

const ICON = { critical: OctagonAlert, warning: ShieldAlert, info: Info } as const;
const TONE = { critical: "text-brand-700 bg-brand-50", warning: "text-warning-600 bg-warning-50", info: "text-info-600 bg-info-50" } as const;

// Kept safe: only same-site links are followed from a notification.
const safeHref = sameSiteHref;

const JOURNEY_HREF = /^\/travel\/([0-9a-f-]{36})(?:#leg-([0-9a-f-]{36}))?$/;

/**
 * "Your car is here" cards do not store the driver's phone (it is sealed at rest). The phone is
 * read from the trip when the page is shown, for trips this person may still see.
 */
async function driverCalls(user: Awaited<ReturnType<typeof requireUser>>, items: { id: string; kind: string; href: string | null }[], fallbackName: string) {
  const out = new Map<string, { name: string; phone: string }>();
  const cards = items.flatMap((n) => {
    const m = n.kind === "pickup.driver_arrived" && n.href ? JOURNEY_HREF.exec(n.href) : null;
    return m ? [{ id: n.id, journeyId: m[1], legId: m[2] ?? null }] : [];
  });
  if (cards.length === 0) return out;
  const visible = await visibleExecutiveIds(user);
  const legs = await prisma.journeySegment.findMany({
    where: { journeyId: { in: cards.map((c) => c.journeyId) }, pickupStatus: "DRIVER_ARRIVED", journey: { ...(visible === null ? {} : { executiveId: { in: visible } }), ...journeyWhere(user) } },
    orderBy: { position: "asc" },
  });
  for (const c of cards) {
    // The leg named in the card; older cards name only the trip.
    const leg = c.legId ? legs.find((l) => l.id === c.legId && l.journeyId === c.journeyId) : legs.find((l) => l.journeyId === c.journeyId);
    const phone = leg ? segmentPhone(leg) : null;
    if (leg && phone) out.set(c.id, { name: leg.driverName || fallbackName, phone });
  }
  return out;
}

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const [user, dict, locale] = await Promise.all([requireUser(EVERYONE), getDictionary(), getLocale()]);
  const t = dict.notices;
  const dt = (d: Date) => `${shortDate(d, locale)}, ${formatTime(d)}`;
  const sp = await searchParams;
  const filter: Filter = typeof sp.show === "string" && (FILTERS as readonly string[]).includes(sp.show) ? (sp.show as Filter) : "new";
  // A staff login sees its tasks and sign-in notices only: cards from a time when the same login
  // worked as a PA may name programmes on days it may no longer see.
  const mine = user.staff ? { userId: user.id, OR: STAFF_KINDS } : { userId: user.id };
  const since = earlierSince();
  const where = { ...mine, ...(filter === "read" ? { readAt: { gte: since } } : { readAt: null }), ...(filter === "critical" ? { severity: "critical" } : {}) };
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: filter === "read" ? { readAt: "desc" } : { createdAt: "desc" }, take: 200 }),
    prisma.notification.count({ where: { ...mine, readAt: null } }),
  ]);
  const drivers = user.staff ? new Map<string, { name: string; phone: string }>() : await driverCalls(user, items, t.driver);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={t.title}
        description={unread ? fmt(t.unread, { count: unread }) : t.caughtUp}
        actions={
          unread > 0 ? (
            <LockForm action={markAllNotificationsRead}>
              <button type="submit" className={buttonClass("secondary")}>
                {t.markAll}
              </button>
            </LockForm>
          ) : undefined
        }
      />
      <nav aria-label={t.filter} className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link key={f} href={f === "new" ? "/notifications" : `/notifications?show=${f}`} aria-current={f === filter ? "page" : undefined} className={cn("rounded-full border px-4 py-2 text-sm font-semibold", f === filter ? "border-ink bg-ink text-surface" : "border-line bg-surface text-ink-soft")}>
            {{ new: t.new, critical: t.critical, read: t.earlier }[f]}
          </Link>
        ))}
      </nav>
      <Card>
        <CardBody>
          {items.length === 0 ? (
            <EmptyState title={filter === "read" ? t.noneEarlier : t.none} description={filter === "read" ? fmt(t.noneEarlierHint, { days: EARLIER_DAYS }) : t.noneHint} />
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
                        {!n.readAt && <Badge tone="brand">{t.new}</Badge>}
                      </div>
                      <p className="mt-0.5 whitespace-pre-line text-sm font-normal text-ink-soft">{n.body}</p>
                      {drivers.get(n.id) && (
                        <CallButton phone={drivers.get(n.id)!.phone} className="mt-2">
                          {fmt(t.callDriver, { name: drivers.get(n.id)!.name })}
                        </CallButton>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                        <span>{dt(n.createdAt)}</span>
                        {href &&
                          (n.readAt ? (
                            <Link href={href} className="inline-flex min-h-11 items-center font-semibold text-brand-700 hover:underline sm:min-h-0">
                              {t.open}
                            </Link>
                          ) : (
                            <LockForm action={openNotification}>
                              <input type="hidden" name="id" value={n.id} />
                              <button type="submit" className="min-h-11 font-semibold text-brand-700 hover:underline sm:min-h-0">
                                {t.open}
                              </button>
                            </LockForm>
                          ))}
                        {!n.readAt && (
                          <LockForm action={markNotificationRead}>
                            <input type="hidden" name="id" value={n.id} />
                            <button type="submit" className="min-h-11 font-semibold text-ink-soft hover:text-ink sm:min-h-0">
                              {t.markRead}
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
