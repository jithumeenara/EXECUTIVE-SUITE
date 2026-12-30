import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { ListRow } from "@/components/ui/list-box";
import { clockWords, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { rupees } from "@/lib/fund-sums";
import type { NearWork } from "@/server/on-the-way";
import { dayRoom } from "@/server/visits";

/** So many stand open; the rest open with one tap. */
const SHOWN = 3;

/** Our works close to a place or a day's way: nearest first, with the stage, amount and who has the file. */
export async function NearWorks({ title, works, more, day }: { title: string; works: NearWork[]; more: number; /** A stop there can be added to this day. */ day?: string }) {
  if (!works.length) return null;
  const t = await getDictionary();
  const w = t.nearWorks;
  const room = day ? await dayRoom(day, new Date()) : null;
  // Where there is time to stop first; the order (nearest first) stays within the two.
  if (room) works = [...works].sort((a, b) => Number(!room(a).length) - Number(!room(b).length));
  const when = (x: NearWork) => {
    const [s] = room?.(x) ?? [];
    return s ? `${fmt(t.visit.stop, { from: clockWords(s.at), until: clockWords(s.until) })} · ${fmt(s.after && s.before ? t.visit.between : s.after ? t.visit.after : t.visit.before, { after: s.after ?? "", before: s.before ?? "" })}` : t.visit.full;
  };
  const note = (x: NearWork) => [fmt(x.approx ? w.about : w.km, { n: Math.round(x.km) }), rupees(x.amount), x.stage ?? t.work.states.none, x.officer].filter(Boolean).join(" · ");
  const row = (x: NearWork) => day ? (
    <div key={x.id} className="list-row ask-row">
      <Link href={`/fund/work/${x.id}`}>
        {x.name}
        <small>{note(x)}</small>
        <small className="near-when">{when(x)}</small>
      </Link>
      <Link href={`/programmes/new?visit=${x.id}&date=${day}`} className="ask-btn press st-done" aria-label={`${t.visit.add}: ${x.name}`}>
        <Icon name="add" /> {t.prog.save}
      </Link>
    </div>
  ) : (
    <ListRow
      key={x.id}
      href={`/fund/work/${x.id}`}
      title={x.name}
      note={note(x)}
    />
  );
  return (
    <section className="near-works" aria-label={title}>
      <h2>{title}</h2>
      <div className="list-box small-rows ask-list">
        {works.slice(0, SHOWN).map(row)}
        {works.length > SHOWN ? (
          <details>
            <summary className="list-row">{fmt(t.today.moreAsks, { n: works.length - SHOWN + more })}</summary>
            {works.slice(SHOWN).map(row)}
            {more ? <p className="near-more">{fmt(w.more, { n: more })}</p> : null}
          </details>
        ) : null}
      </div>
    </section>
  );
}
