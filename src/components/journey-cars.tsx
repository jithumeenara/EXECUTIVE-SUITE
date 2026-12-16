import "server-only";
import { Phone } from "lucide-react";
import { Badge, buttonClass } from "@/components/ui";
import { segmentPhone } from "@/lib/field-crypto";
import { PICKUP_STATUS } from "@/lib/labels";
import { telHref } from "@/lib/programme-contacts";
import { formatTime } from "@/lib/time";
import { fmt } from "@/i18n";
import type { Dictionary } from "@/i18n/dictionaries/en";
import type { DayPlan } from "@/server/day-plan";

type Journey = DayPlan["journeys"][number];

/** A leg with somebody to meet or to call. */
export const hasCar = (s: Journey["segments"][number]) => Boolean(s.driverName || s.driverPhoneSealed) || s.pickupStatus !== "NOT_NEEDED";

/** Who drives, from where, and one tap to call. Server only: the phone is decrypted here, for people who may open the journey. */
export function JourneyCars({ journey, t }: { journey: Journey; t: Dictionary }) {
  const legs = journey.segments.filter(hasCar);
  if (legs.length === 0) return null;
  const over = journey.status === "COMPLETED";
  return (
    <ul className="space-y-2">
      {legs.map((s) => {
        const phone = over ? null : segmentPhone(s);
        return (
          <li key={s.id} className="flex items-center gap-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold">
                {s.driverName || (s.driverPhoneSealed ? t.day.driver : <span className="text-warning-600">{t.day.noDriver}</span>)}
                {s.vehicleNumber && <span className="font-normal text-muted"> · {s.vehicleNumber}</span>}
              </p>
              {s.pickupStatus !== "NOT_NEEDED" && (
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 break-words text-muted">
                  <span className="min-w-0">
                    {fmt(t.day.pickup, { time: formatTime(s.departAt) })} · {s.pickupPoint ?? s.fromPlace}
                  </span>
                  <Badge tone={PICKUP_STATUS[s.pickupStatus].tone}>{t.day[s.pickupStatus]}</Badge>
                </p>
              )}
            </div>
            {phone && (
              <a href={telHref(phone)} className={buttonClass("secondary", "sm", "shrink-0 max-sm:size-[44px] max-sm:rounded-full! max-sm:px-0! print:hidden")} aria-label={`${t.queue.callDriver}${s.driverName ? `: ${s.driverName}` : ""}`}>
                <Phone className="size-4" aria-hidden="true" />
                {/* Narrow screens need the width for the pickup place: the icon alone. */}
                <span className="max-sm:sr-only">{t.day.call}</span>
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}
