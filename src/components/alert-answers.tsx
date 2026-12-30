"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { answerFromApp } from "@/app/(tabs)/answer-actions";
import { addStop, skipStop } from "@/app/(tabs)/visit-actions";
import { QuickForm } from "@/components/form";
import { ALERT_ICONS } from "@/components/ui/icon-map";
import { Arrow, IconTile } from "@/components/ui/icons";
import { TimeField } from "@/components/time-field";
import { Sheet } from "@/components/ui/sheet";
import { CallLink } from "@/components/ui/contact";
import { WhenAsk } from "@/components/when-ask";
import { useT } from "@/i18n/client";
import { clockWords, fmt } from "@/i18n/format";
import type { AlertCard } from "@/server/alert-cards";

/**
 * The alerts that wait for an answer: "left yet?" and "arrived?" as a card with its buttons, the rest one row
 * each. A tap opens one sheet with the words and the answers, the same ones as in Telegram.
 */
export function AlertAnswers({ items }: { items: AlertCard[] }) {
  const t = useT();
  const w = t.today;
  const [state, run, pending] = useActionState(answerFromApp, null);
  const [openId, setOpenId] = useState<string | null>(null);
  // Answered (here or by somebody else): it is no longer in the list, so the sheet closes.
  const open = items.find((x) => x.id === openId) ?? null;
  const hidden = (id: string, type: string) => (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="type" value={type} />
    </>
  );
  // Tapped late: the popup asks when it was, for the alert that was tapped.
  const [tapped, setTapped] = useState<{ id: string; type: string } | null>(null);
  const [closed, setClosed] = useState<typeof state>(null);
  const when = state && !state.ok && state.when && state !== closed ? state.when : null;
  const send = (form: FormData) => {
    setTapped({ id: String(form.get("id")), type: String(form.get("type")) });
    run(form);
  };
  const answer = state?.say && !(!state.ok && state.when) ? (
    <div className={`form-answer ${state.ok ? "is-ok" : "is-error"}`} role={state.ok ? "status" : "alert"}>
      <p>{t.refusals[state.say]}</p>
    </div>
  ) : null;
  const urgent = items.filter((x) => x.urgent);
  const rest = items.filter((x) => !x.urgent);
  return (
    <>
      <WhenAsk when={when} action={answerFromApp} values={{ id: tapped?.id ?? "", type: tapped?.type ?? "" }} onClose={() => setClosed(state)} />
      {open ? null : answer}
      {urgent.map((x) => (
        <div key={x.id} className="tint-ask st-ask" data-alert={x.id}>
          <Link href={x.link?.href ?? "/"} className="press">
            <span>
              <small>{x.asksAt ? fmt(w.askAt, { time: x.asksAt }) : x.lines[0]}</small>
              <b>{x.title}</b>
            </span>
            <Arrow />
          </Link>
          <div className="card-actions">
            {x.answers.slice(0, 1).map((a) => (
              <form key={a.type} action={send}>
                {hidden(x.id, a.type)}
                <button type="submit" disabled={pending} aria-busy={pending || undefined}>
                  {a.label}
                </button>
              </form>
            ))}
            <button type="button" onClick={() => setOpenId(x.id)}>
              {w.otherAnswer}
            </button>
          </div>
        </div>
      ))}
      {rest.length ? (
        <div className="list-box small-rows alert-rows">
          {rest.map((x) => (
            <button key={x.id} type="button" className="list-row row-button" data-alert={x.id} onClick={() => setOpenId(x.id)}>
              <IconTile name={ALERT_ICONS[x.kind]} tone="yellow" />
              <span>{x.title}</span>
              <Arrow />
            </button>
          ))}
        </div>
      ) : null}
      <Sheet open={!!open} onClose={() => setOpenId(null)} label={open?.title ?? w.replies}>
        {open ? (
          <div className="alert-sheet">
            <h2>{open.title}</h2>
            {open.kind === "onTheWay" ? <p>{open.lines[0]}</p> : open.lines.map((l, i) => <p key={i}>{l}</p>)}
            {open.visits.map((v) => (
              <section key={v.id} className="stop-offer" aria-label={v.name}>
                <h3>{v.name}</h3>
                {v.at && v.until ? <p>{fmt(t.visit.stop, { from: clockWords(v.at), until: clockWords(v.until) })}</p> : null}
                {v.after || v.before ? <p className="note">{fmt(v.after && v.before ? t.visit.between : v.after ? t.visit.after : t.visit.before, { after: v.after ?? "", before: v.before ?? "" })}</p> : null}
                {v.at ? (
                  <QuickForm action={addStop} values={{ workId: v.id, day: v.day, at: v.at }} className="btn-big btn-pri">
                    {fmt(t.visit.addAt, { time: clockWords(v.at) })}
                  </QuickForm>
                ) : null}
                <div className="stop-more">
                  <Link href={`/programmes/new?visit=${v.id}&date=${v.day}`}>{t.visit.otherTime}</Link>
                  <Link href={`/fund/work/${v.id}`}>{t.visit.open}</Link>
                  <QuickForm action={skipStop} values={{ workId: v.id, day: v.day }}>
                    {t.visit.skip}
                  </QuickForm>
                </div>
              </section>
            ))}
            {answer}
            {open.calls.map((c) => (
              <CallLink key={c.id} phone={c.phone}>
                {fmt(w.callWho, { name: c.name })}
              </CallLink>
            ))}
            {open.urgent || !open.link || open.visits.length ? null : (
              <Link href={open.link.href} className={"btn-big btn-pri"}>
                {open.link.label}
              </Link>
            )}
            {open.answers.filter((a) => !(a.type === "no" && open.visits.length === 1)).map((a) => (
              <form key={a.type} action={send}>
                {hidden(open.id, a.type)}
                <button type="submit" className={`btn-big ${a === open.answers[0] && open.urgent ? "btn-pri" : "btn-sec"}`} disabled={pending}>
                  {a.label}
                </button>
              </form>
            ))}
            {open.clock ? (
              <form key={open.id} action={run} className="own-time">
                {hidden(open.id, open.clock)}
                <h3>{open.clock === "arrived" ? w.giveArrived : w.giveLeft}</h3>
                <TimeField name="clock" />
                <button type="submit" className="btn-big btn-sec" disabled={pending}>
                  {pending ? w.sending : w.send}
                </button>
              </form>
            ) : null}
            {open.later ? (
              <>
                <h3>{open.kind === "arrivedYet" ? w.moreArrive : open.kind === "landedYet" ? w.moreLand : open.kind === "overYet" ? w.moreOver : open.later.unit === "minutes" ? w.laterMinutes : w.laterDays}</h3>
                <div className="quick-times">
                  {open.later.values.map((v) => (
                    <form key={v.n} action={run}>
                      {hidden(open.id, "later")}
                      <input type="hidden" name="value" value={v.n} />
                      <button type="submit" className="pick" disabled={pending}>
                        {v.label}
                      </button>
                    </form>
                  ))}
                </div>
                <form action={run} className="other-time">
                  {hidden(open.id, "later")}
                  <input name="value" className="input" inputMode="numeric" maxLength={3} autoComplete="off" aria-label={open.later.unit === "minutes" ? w.otherMinutes : w.otherDays} placeholder={open.later.unit === "minutes" ? w.otherMinutes : w.otherDays} />
                  <button type="submit" className="pick" disabled={pending}>
                    {pending ? w.sending : w.send}
                  </button>
                </form>
              </>
            ) : null}
          </div>
        ) : null}
      </Sheet>
    </>
  );
}
