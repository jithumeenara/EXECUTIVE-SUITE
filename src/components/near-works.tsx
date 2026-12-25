import { ListRow } from "@/components/ui/list-box";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { rupees } from "@/lib/fund-sums";
import type { NearWork } from "@/server/on-the-way";

/** So many stand open; the rest open with one tap. */
const SHOWN = 3;

/** Our works close to a place or a day's way: nearest first, with the stage, amount and who has the file. */
export async function NearWorks({ title, works, more }: { title: string; works: NearWork[]; more: number }) {
  if (!works.length) return null;
  const t = await getDictionary();
  const w = t.nearWorks;
  const row = (x: NearWork) => (
    <ListRow
      key={x.id}
      href={`/fund/work/${x.id}`}
      title={x.name}
      note={[fmt(x.approx ? w.about : w.km, { n: Math.round(x.km) }), rupees(x.amount), x.stage ?? t.work.states.none, x.officer].filter(Boolean).join(" · ")}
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
