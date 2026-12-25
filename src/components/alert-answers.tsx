"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { answerFromApp } from "@/app/(tabs)/answer-actions";
import { ALERT_ICONS } from "@/components/ui/icon-map";
import { Arrow, IconTile } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import type { AlertCard } from "@/server/alert-cards";

/** The lines between two empty ones belong together. */
const blocks = (lines: string[]) =>
  lines
    .join("\n")
    .split(/\n{2,}/)
    .map((x) => x.split("\n").filter(Boolean))
    .filter((x) => x.length);

/**
 * The alerts that wait for an answer: "left yet?" as a card with its two buttons, the rest one row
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
  const answer = state?.say ? (
    <div className={`form-answer ${state.ok ? "is-ok" : "is-error"}`} role={state.ok ? "status" : "alert"}>
      <p>{t.refusals[state.say]}</p>
    </div>
  ) : null;
  const urgent = items.filter((x) => x.kind === "leftYet");
  const rest = items.filter((x) => x.kind !== "leftYet");
  return (
    <>
      {open ? null : answer}
      {urgent.map((x) => (
        <div key={x.id} className="tint-ask st-ask" data-alert={x.id}>
          <Link href={x.link?.href ?? "/"} className="press">
            <span>
              <small>{x.lines[0]}</small>
              <b>{x.title}</b>
            </span>
            <Arrow />
          </Link>
          <div className="card-actions">
            <form action={run}>
              {hidden(x.id, "left")}
              <button type="submit" disabled={pending} aria-busy={pending || undefined}>
                {x.answers[0]?.label}
              </button>
            </form>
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
            {open.kind === "onTheWay"
              ? blocks(open.lines).map(([first, ...more], i) => (
                  <p key={i} className={i ? "is-list" : undefined}>
                    {i ? <b>{first}</b> : first}
                    {more.join(" ")}
                  </p>
                ))
              : open.lines.map((l, i) => <p key={i}>{l}</p>)}
            {answer}
            {open.visits.map((v) => (
              <Link key={v.href} href={v.href} className="btn-big btn-pri">
                {v.label}
              </Link>
            ))}
            {open.kind === "leftYet" || !open.link ? null : (
              <Link href={open.link.href} className={`btn-big ${open.visits.length ? "btn-sec" : "btn-pri"}`}>
                {open.link.label}
              </Link>
            )}
            {open.answers.map((a) => (
              <form key={a.type} action={run}>
                {hidden(open.id, a.type)}
                <button type="submit" className={`btn-big ${a.type === "left" ? "btn-pri" : "btn-sec"}`} disabled={pending}>
                  {a.label}
                </button>
              </form>
            ))}
            {open.later ? (
              <>
                <h3>{open.later.unit === "minutes" ? w.laterMinutes : w.laterDays}</h3>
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
