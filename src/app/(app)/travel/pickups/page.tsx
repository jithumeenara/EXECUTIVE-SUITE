import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import Link from "next/link";
import { CarFront, Phone } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, Chips, PageHeader, buttonClass, cn } from "@/components/ui";
import { MANAGERS, executiveFilter, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { PICKUP_STATUS } from "@/lib/labels";
import { pickupCard } from "@/lib/pickup-card";
import { addDaysKey, formatDay, formatTime, istDayRange, todayKey } from "@/lib/time";
import { resendPickupCard, setPickupStatus } from "../actions";
import { segmentPhone } from "@/lib/field-crypto";

export const metadata: Metadata = { title: "Pickup board" };

const COLUMNS = ["PENDING", "CONFIRMED", "DRIVER_ARRIVED", "PICKED_UP"] as const;
type Column = (typeof COLUMNS)[number];
const NEXT: Partial<Record<Column, { to: Column; label: string }>> = {
  PENDING: { to: "CONFIRMED", label: "Driver confirmed" },
  CONFIRMED: { to: "DRIVER_ARRIVED", label: "Driver arrived" },
  DRIVER_ARRIVED: { to: "PICKED_UP", label: "Picked up" },
};
const RANGES = { today: "Today", tomorrow: "Tomorrow", week: "Next 7 days" } as const;
type Range = keyof typeof RANGES;

export default async function PickupBoardPage({ searchParams }: PageProps<"/travel/pickups">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  const range: Range = typeof sp.range === "string" && sp.range in RANGES ? (sp.range as Range) : "today";
  const today = todayKey();
  const startKey = range === "tomorrow" ? addDaysKey(today, 1) : today;
  const endKey = range === "week" ? addDaysKey(today, 7) : addDaysKey(startKey, 1);

  const legs = await prisma.journeySegment.findMany({
    where: {
      pickupStatus: { not: "NOT_NEEDED" },
      departAt: { gte: istDayRange(startKey).start, lt: istDayRange(endKey).start },
      journey: { ...(await executiveFilter(user)), status: { not: "CANCELLED" } },
    },
    include: { journey: { select: { id: true, origin: true, destination: true, executive: { select: { name: true, userId: true } } } } },
    orderBy: { departAt: "asc" },
    take: 200,
  });
  const now = new Date();

  return (
    <>
      <PageHeader title="Pickup board" description="Every arranged-car pickup by status. Tap the next step as it happens." back={{ href: "/travel", label: "Travel" }} />
      <Chips items={(Object.keys(RANGES) as Range[]).map((r) => ({ href: `/travel/pickups?range=${r}`, label: RANGES[r], active: r === range }))} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const items = legs.filter((l) => l.pickupStatus === col);
          return (
            <Card key={col}>
              <CardHeader title={PICKUP_STATUS[col].label} description={`${items.length} pickup${items.length === 1 ? "" : "s"}`} />
              <CardBody>
                {items.length === 0 ? (
                  <p className="text-sm text-muted">None.</p>
                ) : (
                  <ul className="space-y-3">
                    {items.map((l) => {
                      const late = col !== "PICKED_UP" && l.departAt < now;
                      const next = NEXT[col];
                      const phone = segmentPhone(l);
                      const card = pickupCard(l);
                      return (
                        <li key={l.id} className={cn("rounded-lg border p-3", late ? "border-brand-200 bg-brand-50/40" : "border-line")}>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold tabular-nums">
                                {range === "week" ? `${formatDay(l.departAt)} · ` : ""}
                                {formatTime(l.departAt)}
                              </p>
                              <Link href={`/travel/${l.journey.id}`} className="block text-sm font-medium hover:underline">
                                {l.pickupPoint || l.fromPlace} → {l.toPlace}
                              </Link>
                              <p className="text-xs text-muted">{l.journey.executive.name}</p>
                            </div>
                            {late && <Badge tone="danger">Late</Badge>}
                          </div>
                          <p className="mt-2 flex items-center gap-1.5 text-sm">
                            <CarFront className="size-4 shrink-0 text-muted" aria-hidden="true" />
                            <span className="min-w-0 break-words">
                              {l.driverName || "No driver entered"}
                              {l.vehicleNumber ? ` · ${l.vehicleNumber}` : ""}
                            </span>
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {phone && (
                              <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={buttonClass("secondary")} aria-label={`Call ${l.driverName ?? "driver"}`}>
                                <Phone className="size-4" aria-hidden="true" /> Call
                              </a>
                            )}
                            {next && (
                              <LockForm action={setPickupStatus}>
                                <input type="hidden" name="id" value={l.id} />
                                <input type="hidden" name="status" value={next.to} />
                                <button className={buttonClass("primary")}>{next.label}</button>
                              </LockForm>
                            )}
                          </div>
                          {(col === "CONFIRMED" || col === "DRIVER_ARRIVED") && (
                            <details className="mt-3 text-sm">
                              <summary className="cursor-pointer font-semibold text-brand-700">Card for the executive</summary>
                              <div className="mt-2 rounded-lg bg-canvas p-3">
                                <p className="font-semibold">{card.title}</p>
                                <p className="whitespace-pre-line text-ink-soft">{card.body}</p>
                              </div>
                              {col === "DRIVER_ARRIVED" &&
                                (l.journey.executive.userId ? (
                                  <LockForm action={resendPickupCard} className="mt-2">
                                    <input type="hidden" name="id" value={l.id} />
                                    <button className={buttonClass("secondary", "sm")}>Send again</button>
                                  </LockForm>
                                ) : (
                                  <p className="mt-2 text-xs text-muted">The executive has no login linked, so nothing is sent.</p>
                                ))}
                              {col === "CONFIRMED" && <p className="mt-2 text-xs text-muted">Sent automatically when you tap “Driver arrived”.</p>}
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
