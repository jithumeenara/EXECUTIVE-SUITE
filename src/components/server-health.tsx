import "server-only";
import { CheckCircle2, CircleMinus, HeartPulse, TriangleAlert } from "lucide-react";
import { Badge, Card, CardBody, CardHeader } from "@/components/ui";
import { formatDateTime, formatTime } from "@/lib/time";
import type { HealthLine } from "@/lib/server-health";
import { serverHealth } from "@/server/server-health";
import { fmt } from "@/i18n";
import { shortDate } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { dictionaryFor, getLocale } from "@/i18n/server";
import type { Locale } from "@/i18n";

function say(l: HealthLine, t: Dictionary["health"], locale: Locale): string {
  if (l.state === "off") return t.notHere;
  if (l.id === "disk") return fmt(t.percent, { value: l.value! });
  if (l.id === "queue") return l.value ? fmt(t.waiting, { count: l.value, time: formatTime(l.at!) }) : t.none;
  if (l.id === "certificate") return l.value! < 0 ? fmt(t.ended, { date: shortDate(l.at!, locale) }) : fmt(t.ends, { date: shortDate(l.at!, locale), days: l.value! });
  return l.at ? formatDateTime(l.at) : t.never;
}

/** Backups, restore test, certificate, queue and disk in six lines. */
export async function ServerHealth() {
  const [lines, locale] = await Promise.all([serverHealth(), getLocale()]);
  const t = dictionaryFor(locale).health;
  const bad = lines.filter((l) => l.state === "bad");
  return (
    <Card className="mb-8 scroll-mt-20" id="section-health">
      <CardHeader title={t.title} description={t.desc} icon={<HeartPulse />} action={bad.length > 0 ? <Badge tone="danger">{t.look}</Badge> : lines.every((l) => l.state === "ok") ? <Badge tone="success">{t.allWell}</Badge> : undefined} />
      <CardBody>
        <dl className="divide-y divide-line">
          {lines.map((l) => {
            const Icon = l.state === "ok" ? CheckCircle2 : l.state === "bad" ? TriangleAlert : CircleMinus;
            return (
              <div key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 text-sm">
                <Icon className={`size-4 shrink-0 ${l.state === "ok" ? "text-success-600" : l.state === "bad" ? "text-brand-700" : "text-muted"}`} aria-hidden="true" />
                <dt className="min-w-0 flex-1 text-ink-soft">{t[l.id]}</dt>
                <dd className={`tabular-nums ${l.state === "off" ? "text-muted" : "font-semibold"}`}>
                  {say(l, t, locale)}
                  {l.state === "bad" && <span className="sr-only">, {t.look}</span>}
                </dd>
                {l.detail && <dd className="basis-full break-words pl-7 text-xs text-muted">{l.detail}</dd>}
              </div>
            );
          })}
        </dl>
      </CardBody>
    </Card>
  );
}
