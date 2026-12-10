import { Badge } from "@/components/ui";
import { expiryState } from "@/lib/fleet";
import { formatDate, todayKey } from "@/lib/time";

/** "Expired 3 Dec 2026" (red) or "Ends 20 Dec 2026" (amber); nothing when valid for more than 30 days. */
export function ExpiryBadge({ label, date }: { label: string; date: Date | null }) {
  const state = expiryState(date, todayKey());
  if (!date || state === "ok" || state === "none") return null;
  return (
    <Badge tone={state === "expired" ? "danger" : "warning"}>
      {label} {state === "expired" ? "expired" : "ends"} {formatDate(date)}
    </Badge>
  );
}
