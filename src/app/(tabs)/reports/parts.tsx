import { kindName } from "@/lib/kinds";
import type { ReactNode } from "react";
import { StatusDot, type Status } from "@/components/ui/status";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { clockWords, dmy, fmt } from "@/i18n/format";
import { rupees } from "@/lib/fund-sums";
import type { AnswerStats, Bucket, DaySheetData, FundLine, FundsReportData, OnTimeReportData, ProgrammesReportData } from "@/lib/report-data";
import { dayBucket } from "@/lib/report-stats";
import { GRACE_MIN } from "@/lib/on-time";
import { lateWords, minutesWords } from "@/lib/report-sheets";

// The reports as they show on screen and print: rows, never wide tables, so they read on a
// 360 px phone. The same markup is printed (report.css hides the menu and the buttons).

const STATUS_OF: Record<Bucket, Status> = { attended: "done", upcoming: "next", unmarked: "ask", missed: "no", cancelled: "no", postponed: "put" };

/** Times as the rest of the app says them. */
const clock = clockWords;

/** One label and one value on a line. */
function Row({ label, value, strong = false }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <li className={strong ? "rep-row is-strong" : "rep-row"}>
      <span>{label}</span>
      <b>{value}</b>
    </li>
  );
}

const Rows = ({ children, label }: { children: ReactNode; label?: string }) => (
  <ul className="rep-rows" aria-label={label}>
    {children}
  </ul>
);

const H = ({ children }: { children: ReactNode }) => <h3 className="rep-h">{children}</h3>;

const weekday = (key: string, days: readonly string[]) => days[new Date(`${key}T00:00:00Z`).getUTCDay()];

// ---- Day sheet ----

export function DaySheetView({ d, t }: { d: DaySheetData; t: Dictionary }) {
  const w = t.reports;
  const role = (r: string) => (t.trip.roles as Record<string, string>)[r] ?? r;
  const kind = (k: string) => kindName(t, k);
  const mode = (m: string) => (t.trip.modes as Record<string, string>)[m] ?? m;
  return (
    <>
      <p className="rep-sub">
        {weekday(d.day, t.days)}, {dmy(d.day)}
      </p>
      {d.programmes.length === 0 ? <p className="rep-empty">{w.noProgrammes}</p> : null}
      <ol className="rep-items">
        {d.programmes.map((p) => {
          const b = dayBucket(p);
          const trip = p.trip;
          return (
            <li key={p.id} className="rep-item">
              <div className="rep-item-head">
                <span className="rep-time">
                  {clock(p.start)}
                </span>
                <span className="rep-badge">
                  <StatusDot status={STATUS_OF[b]} />
                  {w.bucket[b]}
                </span>
              </div>
              <b className="rep-name">{p.title}</b>
              <small>
                {kind(p.kind)}
                {p.place ? ` · ${p.place}` : ""}
                {p.reach ? ` · ${fmt(t.prog.reachAt, { time: clock(p.reach) })}` : ""}
              </small>
              {trip ? (
                <dl className="rep-trip">
                  {trip.driver ? (
                    <div>
                      <dt>{w.driver}</dt>
                      <dd>{trip.driver.name}</dd>
                    </div>
                  ) : null}
                  {trip.vehicle ? (
                    <div>
                      <dt>{w.vehicle}</dt>
                      <dd>{trip.vehicle}</dd>
                    </div>
                  ) : null}
                  {trip.along.length ? (
                    <div>
                      <dt>{w.along}</dt>
                      <dd>{trip.along.map((a) => a.name).join(", ")}</dd>
                    </div>
                  ) : null}
                  {trip.leaveAt || trip.km || trip.minutes || trip.left || trip.arrived ? (
                    <div>
                      <dt>{t.trip.title}</dt>
                      <dd>
                        {[trip.leaveAt ? fmt(w.leaveAt, { time: clock(trip.leaveAt) }) : null, trip.km ? fmt(w.km, { n: trip.km }) : null, trip.minutes ? minutesWords(trip.minutes, w) : null, trip.left ? fmt(w.leftAt, { time: clock(trip.left) }) : null, trip.arrived ? fmt(w.arrivedAt, { time: clock(trip.arrived) }) : null].filter(Boolean).join(" · ")}
                      </dd>
                    </div>
                  ) : null}
                  {trip.legs.map((l, i) => (
                    <div key={i}>
                      <dt>{mode(l.mode)}</dt>
                      <dd>
                        {l.from} → {l.to} · {l.departs.day === d.day ? "" : `${dmy(l.departs.day)} `}
                        {clock(l.departs.time)} – {l.arrives.day === d.day ? "" : `${dmy(l.arrives.day)} `}
                        {clock(l.arrives.time)}
                        {l.carrier ? ` · ${l.carrier}` : ""}
                        {l.pickup ? ` · ${fmt(w.pickup, { name: l.pickup })}` : ""}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <small className="rep-none">{w.noTrip}</small>
              )}
            </li>
          );
        })}
      </ol>
      {d.truncated ? <p className="note">{fmt(w.daySheetCut, { n: d.programmes.length })}</p> : null}
      <H>{w.people}</H>
      {d.people.length === 0 ? (
        <p className="rep-empty">{w.noPeople}</p>
      ) : (
        <Rows label={w.people}>
          {d.people.map((p) => (
            <Row key={p.id} label={p.name} value={`${role(p.role)} · ${p.as.map((a) => w.as[a]).join(", ")}`} />
          ))}
        </Rows>
      )}
    </>
  );
}

// ---- Programmes ----

export function ProgrammesView({ r, t, cap }: { r: ProgrammesReportData; t: Dictionary; cap: number }) {
  const w = t.reports;
  const s = r.stats;
  const kind = (k: string) => kindName(t, k);
  if (s.total === 0) return <p className="rep-empty">{w.empty}</p>;
  return (
    <>
      {r.capped ? <p className="note">{fmt(w.capped, { n: cap })}</p> : null}
      <Rows label={w.total}>
        <Row label={w.total} value={s.total} strong />
        {(Object.keys(s.byBucket) as Bucket[]).map((b) => (
          <Row key={b} label={w.bucket[b]} value={s.byBucket[b]} />
        ))}
        <Row label={w.placesAttended} value={s.places} />
      </Rows>
      <H>{w.byType}</H>
      <Rows label={w.byType}>
        {s.byKind
          .filter((k) => k.total > 0)
          .map((k) => (
            <Row key={k.kind} label={kind(k.kind)} value={fmt(w.typeLine, { attended: k.attended, total: k.total })} />
          ))}
      </Rows>
      {s.topPlaces.length ? (
        <>
          <H>{w.topPlaces}</H>
          <Rows label={w.topPlaces}>
            {s.topPlaces.map((p, i) => (
              <Row key={i} label={p.name} value={p.attended} />
            ))}
          </Rows>
        </>
      ) : null}
      <H>{w.list}</H>
      <ol className="rep-items is-tight">
        {r.list.map((p, i) => (
          <li key={i} className="rep-item">
            <div className="rep-item-head">
              <span className="rep-time">
                {dmy(p.day).slice(0, 5)} · {clock(p.start)}
              </span>
              <span className="rep-badge">
                <StatusDot status={STATUS_OF[p.bucket]} />
                {w.bucket[p.bucket]}
              </span>
            </div>
            <b className="rep-name">{p.title}</b>
            <small>
              {kind(p.kind)}
              {p.place ? ` · ${p.place}` : ""}
            </small>
          </li>
        ))}
      </ol>
      {r.notListed > 0 ? <p className="note">{fmt(w.notListed, { n: r.notListed })}</p> : null}
    </>
  );
}

// ---- On time ----

const ON_TIME = { onTime: "done", late: "no", unmarked: "ask" } as const;

export function OnTimeView({ r, t }: { r: OnTimeReportData; t: Dictionary }) {
  const w = t.reports;
  if (r.list.length === 0) return <p className="rep-empty">{w.empty}</p>;
  return (
    <>
      <Rows label={w.cards.ontime.title}>
        <Row label={w.onTimeN} value={r.onTime} strong />
        <Row label={w.lateN} value={r.late} strong />
        {r.averageLate === null ? null : <Row label={w.averageLate} value={minutesWords(r.averageLate, w)} />}
        <Row label={w.unmarkedN} value={r.unmarked} />
      </Rows>
      <p className="note">{fmt(w.onTimeRule, { n: GRACE_MIN })}</p>
      <H>{w.list}</H>
      <ol className="rep-items is-tight">
        {r.list.map((p, i) => (
          <li key={i} className="rep-item">
            <div className="rep-item-head">
              <span className="rep-time">
                {dmy(p.day).slice(0, 5)} · {fmt(w.dueAt, { time: clock(p.due) })}
              </span>
              <span className="rep-badge">
                <StatusDot status={ON_TIME[p.state]} />
                {p.late === null ? w.unmarkedN : p.state === "onTime" ? w.onTimeN : lateWords(p.late, w)}
              </span>
            </div>
            <b className="rep-name">{p.title}</b>
            <small>{[p.place, p.arrived ? fmt(w.arrivedAt, { time: clock(p.arrived) }) : null].filter(Boolean).join(" · ")}</small>
          </li>
        ))}
      </ol>
      {r.notListed > 0 ? <p className="note">{fmt(w.notListed, { n: r.notListed })}</p> : null}
    </>
  );
}

// ---- Funds ----

/** "Left" the way the fund page says it: an amount, "no amount given", or "limit crossed · ₹… over". */
function leftText(f: Pick<FundLine, "balance">, t: Dictionary): string {
  if (f.balance === null) return t.fund.noLimit;
  if (f.balance < 0) return `${t.fund.over} · ${fmt(t.fund.overBy, { amount: rupees(f.balance) })}`;
  return rupees(f.balance);
}

function FundLines({ f, t, limit }: { f: FundLine; t: Dictionary; limit: string }) {
  const w = t.reports;
  return (
    <Rows>
      <Row label={w.remaining} value={leftText(f, t)} strong />
      <Row label={limit} value={f.limit === null ? t.fund.noLimit : rupees(f.limit)} />
      <Row label={t.fund.used} value={rupees(f.used)} />
      <Row label={t.fund.spent} value={rupees(f.spent)} />
      <Row label={t.fund.needed} value={rupees(f.needed)} />
    </Rows>
  );
}

export function FundsView({ r, t, whole, fy }: { r: FundsReportData; t: Dictionary; whole: boolean; fy: string }) {
  const w = t.reports;
  if (r.funds.length === 0) return <p className="rep-empty">{t.fund.noFund}</p>;
  const limit = whole ? t.fund.termLimit : t.fund.yearLimit;
  return (
    <>
      {!whole ? <p className="note">{fmt(w.fundYear, { fy })}</p> : null}
      {r.all ? (
        <>
          <H>{w.allFunds}</H>
          <FundLines f={r.all} t={t} limit={limit} />
          {r.funds.some((f) => f.covers !== null) ? <p className="note">{t.fund.notAllYearly}</p> : null}
        </>
      ) : null}
      {r.funds.map((f) => (
        <section key={f.id} className="rep-fund">
          <H>{f.name}</H>
          {f.covers !== null ? <p className="note">{fmt(w.fundCovers, { period: f.covers || w.wholeTerm })}</p> : null}
          <FundLines f={f.figures} t={t} limit={f.covers === null ? limit : t.fund.periodLimit} />
          {f.categories.length ? (
            <>
              <h4 className="rep-h2">{w.categories}</h4>
              <ul className="rep-items is-tight">
                {f.categories.map((c, i) => (
                  <li key={i} className="rep-item">
                    <b className="rep-name">{c.name}</b>
                    <small>
                      {c.works === 1 ? t.fund.oneWork : fmt(t.fund.works, { n: c.works })} · {t.fund.spent} {rupees(c.spent)} · {t.fund.used} {rupees(c.used)} · {w.remaining} {leftText(c, t)}
                    </small>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {f.works.length ? (
            <>
              <h4 className="rep-h2">{w.works}</h4>
              <ul className="rep-items is-tight">
                {f.works.map((x, i) => (
                  <li key={i} className="rep-item">
                    <b className="rep-name">{x.name}</b>
                    <small>
                      {x.category}
                      {x.place ? ` · ${x.place}` : ""}
                    </small>
                    <small>
                      {w.sanctioned} {rupees(x.sanctioned)} · {t.fund.spent} {rupees(x.spent)} · {w.workState[x.state]}
                      {x.stage ? ` · ${x.stage}` : ""}
                    </small>
                  </li>
                ))}
              </ul>
              {f.notListed > 0 ? <p className="note">{fmt(w.notListed, { n: f.notListed })}</p> : null}
            </>
          ) : null}
        </section>
      ))}
    </>
  );
}

// ---- Telegram answer times ----

export function AnswersView({ a, t }: { a: AnswerStats; t: Dictionary }) {
  const w = t.reports;
  const m = (x: number | null) => minutesWords(x, w) || "–";
  const name = (k: string) => (t.alertsPage.names as Record<string, string>)[k] ?? k;
  if (a.sent === 0 && a.notReached === 0) return <p className="rep-empty">{w.noAlerts}</p>;
  return (
    <>
      <Rows label={w.cards.answers.title}>
        <Row label={w.sent} value={a.sent} strong />
        <Row label={w.answered} value={a.answered} />
        <Row label={w.waiting} value={a.waiting} />
        <Row label={w.noAnswer} value={a.noAnswer} />
        <Row label={w.notReached} value={a.notReached} />
      </Rows>
      {a.answered > 0 ? (
        <>
          <H>{w.usualTime}</H>
          <Rows>
            <Row label={w.usualTime} value={m(a.time.median)} strong />
            <Row label={w.averageTime} value={m(a.time.mean)} />
            <Row label={w.fastest} value={m(a.time.fastest)} />
            <Row label={w.slowest} value={m(a.time.slowest)} />
            <Row label={w.within5} value={a.within.m5} />
            <Row label={w.within30} value={a.within.m30} />
            <Row label={w.within2h} value={a.within.h2} />
            <Row label={w.slower} value={a.within.later} />
          </Rows>
          <H>{w.byWay}</H>
          <Rows>
            {a.byWay.map((x) => (
              <Row key={x.way} label={w.way[x.way]} value={`${x.answered} · ${m(x.median)}`} />
            ))}
          </Rows>
        </>
      ) : null}
      {a.byKind.length ? (
        <>
          <H>{w.byKind}</H>
          <Rows>
            {a.byKind.map((k) => (
              <Row key={k.kind} label={name(k.kind)} value={`${k.answered}/${k.sent} · ${m(k.median)}`} />
            ))}
          </Rows>
        </>
      ) : null}
    </>
  );
}
