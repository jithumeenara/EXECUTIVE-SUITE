import Link from "next/link";
import { CallLink } from "@/components/ui/contact";
import { Icon, IconTile } from "@/components/ui/icons";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt } from "@/i18n/format";
import type { WithThem } from "@/server/with-now";

/** The last row of the dashboard: who is with the member now. A tap opens the names (owner, 27 Dec 2026). */
export function WithNow({ t, who }: { t: Dictionary; who: WithThem }) {
  const w = t.dash;
  const n = who.people.length + (who.driver ? 1 : 0);
  const where = fmt({ way: w.withWay, on: w.withOn, next: w.withNext, last: w.withLast }[who.as], { title: who.title });
  const row = (key: string, name: string, note: string | null, phone: string | null) => (
    <div key={key} className="list-row with-row">
      <span>
        {name}
        {note ? <small>{note}</small> : null}
      </span>
      {phone ? <CallLink phone={phone} label={fmt(t.today.callWho, { name })}>{t.today.call}</CallLink> : null}
    </div>
  );
  return (
    <section className="dash-with" aria-label={w.withNow}>
      <details className="list-box small-rows">
        <summary className="list-row">
          <IconTile name="people" tone="blue" />
          <span>
            {w.withNow}
            <small>{n || who.car ? [n === 0 ? null : n === 1 ? w.withOne : fmt(w.withCount, { n }), who.car].filter(Boolean).join(" · ") : w.withNobody}</small>
          </span>
          <i className="with-turn" aria-hidden="true">
            <Icon name="next" />
          </i>
        </summary>
        <p className="with-where">{where}</p>
        {who.driver ? row("driver", who.driver.name, [w.withDriver, who.car].filter(Boolean).join(" · "), who.driver.phone) : null}
        {who.people.map((p) => row(p.id, p.name, null, p.phone))}
        {who.people.length ? null : (
          <Link href={`/programmes/${who.programmeId}`} className="list-row">
            <Icon name="add" />
            <span>{w.withAdd}</span>
          </Link>
        )}
      </details>
    </section>
  );
}
