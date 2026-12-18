import { Badge } from "@/components/ui";
import { expiryState } from "@/lib/fleet";
import { todayKey } from "@/lib/time";
import { fmt } from "@/i18n";
import { shortDate } from "@/i18n/dates";
import { getDictionary, getLocale } from "@/i18n/server";

/** "Expired 3 Dec 2026" (red) or "Ends 20 Dec 2026" (amber); nothing when valid for more than 30 days. */
export async function ExpiryBadge({ label, date }: { label: string; date: Date | null }) {
  const state = expiryState(date, todayKey());
  if (!date || state === "ok" || state === "none") return null;
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  const t = dict.travel.fleet;
  return <Badge tone={state === "expired" ? "danger" : "warning"}>{fmt(state === "expired" ? t.expired : t.ends, { label, date: shortDate(date, locale) })}</Badge>;
}
