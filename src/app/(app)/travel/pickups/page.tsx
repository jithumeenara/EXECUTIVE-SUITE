import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import Link from "next/link";
import { CarFront } from "lucide-react";
import { CallButton } from "@/components/call-buttons";
import { Badge, Card, CardBody, CardHeader, Chips, PageHeader, buttonClass, cn } from "@/components/ui";
import { MANAGERS, executiveFilter, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { journeyWhere } from "@/server/programme-privacy";
import { pickupCard } from "@/lib/pickup-card";
import { addDaysKey, formatTime, istDayRange, todayKey } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDay } from "@/i18n/dates";
import { resendPickupCard, setPickupStatus } from "../actions";
import { segmentPhone } from "@/lib/field-crypto";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).travel.pickups.title };
}

const COLUMNS = ["PENDING", "CONFIRMED", "DRIVER_ARRIVED", "PICKED_UP"] as const;
type Column = (typeof COLUMNS)[number];
const NEXT: Partial<Record<Column, { to: Column; label: "driverConfirmed" | "driverArrived" | "pickedUp" }>> = {
  PENDING: { to: "CONFIRMED", label: "driverConfirmed" },
  CONFIRMED: { to: "DRIVER_ARRIVED", label: "driverArrived" },
  DRIVER_ARRIVED: { to: "PICKED_UP", label: "pickedUp" },
};
const RANGES = ["today", "tomorrow", "week"] as const;
type Range = (typeof RANGES)[number];

export default async function PickupBoardPage({ searchParams }: PageProps<"/travel/pickups">) {
  const [user, dict, locale] = await Promise.all([requireUser(MANAGERS), getDictionary(), getLocale()]);
  const tr = dict.travel;
  const t = tr.pickups;
  const sp = await searchParams;
  const range: Range = typeof sp.range === "string" && (RANGES as readonly string[]).includes(sp.range) ? (sp.range as Range) : "today";
  const today = todayKey();
  const startKey = range === "tomorrow" ? addDaysKey(today, 1) : today;
  const endKey = range === "week" ? addDaysKey(today, 7) : addDaysKey(startKey, 1);

  const legs = await prisma.journeySegment.findMany({
    where: {
      pickupStatus: { not: "NOT_NEEDED" },
      departAt: { gte: istDayRange(startKey).start, lt: istDayRange(endKey).start },
      journey: { ...(await executiveFilter(user)), status: { not: "CANCELLED" }, ...journeyWhere(user) },
    },
    include: { journey: { select: { id: true, origin: true, destination: true, executive: { select: { name: true, userId: true } } } } },
    orderBy: { departAt: "asc" },
    take: 200,
  });
  const now = new Date();

  return (
    <>
      <PageHeader title={t.title} description={t.desc} back={{ href: "/travel", label: tr.title }} />
      <Chips items={RANGES.map((r) => ({ href: `/travel/pickups?range=${r}`, label: t[r], active: r === range }))} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const items = legs.filter((l) => l.pickupStatus === col);
          return (
            <Card key={col}>
              <CardHeader title={tr.pickupStatus[col]} description={items.length === 1 ? t.one : fmt(t.count, { count: items.length })} />
              <CardBody>
                {items.length === 0 ? (
                  <p className="text-sm text-muted">{t.none}</p>
                ) : (
                  <ul className="space-y-3">
                    {items.map((l) => {
                      const late = col !== "PICKED_UP" && l.departAt < now;
                      const next = NEXT[col];
                      const phone = segmentPhone(l);
                      const card = pickupCard(l, dict.messages.pickup);
                      return (
                        <li key={l.id} className={cn("rounded-lg border p-3", late ? "border-brand-200 bg-brand-50/40" : "border-line")}>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold tabular-nums">
                                {range === "week" ? `${shortDay(l.departAt, locale)} · ` : ""}
                                {formatTime(l.departAt)}
                              </p>
                              <Link href={`/travel/${l.journey.id}`} className="block text-sm font-medium hover:underline">
                                {l.pickupPoint || l.fromPlace} → {l.toPlace}
                              </Link>
                              <p className="text-xs text-muted">{l.journey.executive.name}</p>
                            </div>
                            {late && <Badge tone="danger">{t.late}</Badge>}
                          </div>
                          <p className="mt-2 flex items-center gap-1.5 text-sm">
                            <CarFront className="size-4 shrink-0 text-muted" aria-hidden="true" />
                            <span className="min-w-0 break-words">
                              {l.driverName || t.noDriver}
                              {l.vehicleNumber ? ` · ${l.vehicleNumber}` : ""}
                            </span>
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {phone && (
                              <CallButton phone={phone} size="md" label={fmt(t.callDriver, { name: l.driverName ?? t.driverWord })}>
                                {t.call}
                              </CallButton>
                            )}
                            {next && (
                              <LockForm action={setPickupStatus}>
                                <input type="hidden" name="id" value={l.id} />
                                <input type="hidden" name="status" value={next.to} />
                                <button className={buttonClass("primary")}>{t[next.label]}</button>
                              </LockForm>
                            )}
                          </div>
                          {(col === "CONFIRMED" || col === "DRIVER_ARRIVED") && (
                            <details className="mt-3 text-sm">
                              <summary className="cursor-pointer font-semibold text-brand-700">{t.cardFor}</summary>
                              <div className="mt-2 rounded-lg bg-canvas p-3">
                                <p className="font-semibold">{card.title}</p>
                                <p className="whitespace-pre-line text-ink-soft">{card.body}</p>
                              </div>
                              {col === "DRIVER_ARRIVED" &&
                                (l.journey.executive.userId ? (
                                  <LockForm action={resendPickupCard} className="mt-2">
                                    <input type="hidden" name="id" value={l.id} />
                                    <button className={buttonClass("secondary", "sm")}>{t.sendAgain}</button>
                                  </LockForm>
                                ) : (
                                  <p className="mt-2 text-xs text-muted">{t.noLogin}</p>
                                ))}
                              {col === "CONFIRMED" && <p className="mt-2 text-xs text-muted">{t.sentAuto}</p>}
                            </details>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>
    </>
  );
}
