import Link from "next/link";
import { CallLink } from "@/components/ui/contact";
import { IconTile } from "@/components/ui/icons";
import { getDictionary } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { delhiContact } from "@/server/where";

/** On a day in Delhi: who looks after things at the office there, with a call button. */
export async function DelhiContact() {
  const [t, c] = await Promise.all([getDictionary(), delhiContact()]);
  const w = t.where;
  if (!c)
    return (
      <p className="note delhi-who">
        <Link href="/settings/people">{w.contactNone}</Link>
      </p>
    );
  return (
    <div className="stay-row">
      <IconTile name="people" tone="blue" />
      <span>
        <small>{c.label || w.delhiOffice}</small>
        <b>{c.name}</b>
      </span>
      {c.phone ? (
        <CallLink phone={c.phone} className="btn-big inf-btn" label={fmt(t.trip.call, { name: c.name })}>
          {t.today.call}
        </CallLink>
      ) : null}
    </div>
  );
}
