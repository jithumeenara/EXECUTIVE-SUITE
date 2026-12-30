import { io } from "next/cache";
import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { Panels } from "@/components/ui/panels";
import { Icon } from "@/components/ui/icons";
import { heldText, workStatus } from "@/components/fund-parts";
import { signedIn } from "@/components/page-boundary";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { UploadSheet } from "@/components/upload-sheet";
import { BackLink, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { statusClass } from "@/components/ui/status";
import { dmy, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import type { CurrentUser } from "@/lib/authz";
import { openTo } from "@/lib/private";
import { eyesOf } from "@/server/private";
import { nameFor } from "@/server/hidden-admin";
import { prisma } from "@/lib/db";
import { CallLink } from "@/components/ui/contact";
import { FIELD, openField } from "@/lib/field-crypto";
import { amountForInput } from "@/lib/fund-input";
import { officersOf } from "@/lib/officers";
import { fyLabel, rupees } from "@/lib/fund-sums";
import { slotsBefore, stagesAhead } from "@/lib/stage-list";
import { showsDelhi } from "@/lib/term";
import { istDateKey, todayKey } from "@/lib/time";
import { holdOf, inElection, isClosed } from "@/lib/work-rules";
import { electionPeriods, toMoves } from "@/server/funds";
import { getMember } from "@/server/member";
import { stageData } from "@/server/works";
import { submitWorkFile } from "../actions";
import { AddDaysSheet, FileMovedSheet, RemoveWorkSheet, StagePlanner } from "../work-parts";
import "@/app/fund.css";

const OFFICER = { id: true, name: true, designation: true, office: true, phoneSealed: true } as const;
const officerLabel = (o: { name: string; designation: string | null }) => (o.designation ? `${o.name} (${o.designation})` : o.name);

// A work (fund-05, fund-06): name, status, amount, spent, place; a tinted box with who holds the
// file now and for how many days (വിളിക്കുക, ദിവസം കൂട്ടുക, മാപ്പ്); the timeline of moves and the
// stages still to come; details; documents (6.5); one fixed button ഫയൽ നീങ്ങി. Every office login.
export default signedIn(async function WorkPage({ params, searchParams, user }: PageProps<"/fund/work/[id]"> & { user: CurrentUser }) {
  const shown = await nameFor(user);
  await io();
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getDictionary();
  const w = t.work;
  const eyes = await eyesOf(user.id);
  const [work, officers, election, member] = await Promise.all([
    prisma.work.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        place: true,
        latitude: true,
        longitude: true,
        fy: true,
        since: true,
        sanctioned: true,
        spent: true,
        area: true,
        esakshi: true,
        followUpOn: true,
        note: true,
        version: true,
        removedAt: true,
        files: { orderBy: { createdAt: "desc" }, select: { id: true, fileName: true, contentType: true, sizeBytes: true, createdAt: true } },
        responsible: { select: { name: true } },
        todos: { where: { OR: [{ programmeId: null }, { programme: openTo(eyes) }] }, orderBy: { createdAt: "asc" }, take: 5, select: { id: true, text: true, programme: { select: { id: true, title: true, kind: true, startsAt: true } } } },
        category: { select: { id: true, name: true } },
        officers: { orderBy: { position: "asc" }, select: { stageId: true, officer: { select: { id: true, name: true, designation: true, active: true } } } },
        moves: {
          orderBy: [{ onDay: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            onDay: true,
            createdAt: true,
            note: true,
            byId: true,
            byName: true,
            stage: { select: { id: true, name: true, alertDays: true, mark: true, position: true } },
            officer: { select: OFFICER },
            officers: { orderBy: { position: "asc" }, select: { officer: { select: OFFICER } } },
            extensions: { select: { days: true } },
          },
        },
      },
    }),
    prisma.officer.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, designation: true } }),
    electionPeriods(),
    getMember(),
  ]);
  if (!work || work.removedAt) notFound();
  const d = await stageData(prisma, work.category.id, work.id);
  const today = todayKey();
  const moves = toMoves(work.moves);
  const hold = holdOf(moves, today, election);
  const cur = work.moves.find((m) => m.id === hold?.move.id) ?? null;
  const status = workStatus(hold);
  const closed = isClosed(hold?.move ?? null);
  const holders = (cur ? officersOf(cur) : []).map((o) => ({ ...o, phone: openField(o.phoneSealed, FIELD.officerPhone) }));
  const map = work.latitude !== null && work.longitude !== null ? `https://www.google.com/maps/search/?api=1&query=${work.latitude},${work.longitude}` : null;
  // Stages still to come: the work's own list after the current stage, not visited yet.
  const curPos = cur?.stage.position ?? -1;
  const visited = new Set(work.moves.map((m) => m.stage.id));
  const ahead = stagesAhead(d.list, cur?.stage.id ?? null, visited, curPos, new Set(d.plan.filter((p) => p.mode === "added").map((p) => p.stageId)));
  const officersAt = (stageId: string) => work.officers.filter((o) => o.stageId === stageId && o.officer.active).map((o) => o.officer);
  const planOf = new Map(d.plan.map((p) => [p.stageId, p]));
  const dayKeyOf = (x: Date | null | undefined) => (x ? x.toISOString().slice(0, 10) : "");
  const planStage = (s: { id: string; name: string; mark: string | null }, canSkip: boolean) => {
    const p = planOf.get(s.id);
    const on = dayKeyOf(p?.expectedOn);
    const late = !!on && on < today;
    return {
      id: s.id,
      name: s.name,
      expectedOn: on,
      expectedText: on ? fmt(late ? w.pastShort : w.expectedShort, { date: dmy(on) }) : "",
      amount: amountForInput(p?.amount ?? null),
      amountText: p?.amount != null ? rupees(Number(p.amount)) : "",
      officerIds: officersAt(s.id).map((o) => o.id),
      officerText: officersAt(s.id).map(officerLabel).join(", "),
      past: late,
      canSkip,
    };
  };
  const planStages = ahead.map((s) => planStage(s, !s.mark));
  // Stages the file has been at that carry a date or an amount: shown below, so a slip can be put right.
  const donePlans = d.active.filter((s) => visited.has(s.id) && (planOf.get(s.id)?.amount != null || planOf.get(s.id)?.expectedOn)).map((s) => planStage(s, false));
  const listIds = new Set(d.list.map((s) => s.id));
  const skippedIds = new Set(d.plan.filter((p) => p.mode === "skipped").map((p) => p.stageId));
  const addable = d.active.filter((s) => !listIds.has(s.id) && !skippedIds.has(s.id) && !visited.has(s.id)).map((s) => ({ id: s.id, name: s.name }));
  const skipped = d.active.filter((s) => skippedIds.has(s.id) && !listIds.has(s.id)).map((s) => ({ id: s.id, name: s.name }));
  // Only amounts the page shows are counted: a stage switched off or no longer in the list is not.
  const amounts = [...planStages, ...donePlans].flatMap((s) => planOf.get(s.id)?.amount ?? []).map(Number);
  const plannedTotal = amounts.reduce((a, n) => a + n, 0);
  const hasAmount = amounts.length > 0;
  const plannedText = hasAmount ? fmt(w.planned, { amount: rupees(plannedTotal) }) : "";
  const overText = hasAmount && plannedTotal > Number(work.sanctioned) ? fmt(w.plannedOver, { amount: rupees(plannedTotal - Number(work.sanctioned)) }) : "";
  // The file's stage choices: the work's list, and the stage it is at when that is not in it.
  const moveStages = [...d.list.map((s) => ({ id: s.id, name: s.name }))];
  if (cur && !moveStages.some((s) => s.id === cur.stage.id) && d.active.some((s) => s.id === cur.stage.id)) moveStages.push({ id: cur.stage.id, name: cur.stage.name });
  const plannedOfficers: Record<string, string[]> = {};
  for (const s of moveStages) if (officersAt(s.id).length) plannedOfficers[s.id] = officersAt(s.id).map((o) => o.id);
  // Nothing ahead and the file's own stage deleted: the person chooses, nothing is picked for them.
  const nextStage = ahead[0]?.id ?? (cur ? moveStages.find((s) => s.id === cur.stage.id)?.id : moveStages[0]?.id) ?? "";
  const stateWord = !hold ? w.states.none : closed ? w.states.closed : w.states[hold.state];
  const kicker = hold ? (hold.days === 1 ? w.fileNowOne : fmt(w.fileNow, { n: hold.days })) : "";
  const limitText = hold ? (hold.days > hold.limit ? fmt(w.limitCrossed, { n: hold.limit }) : fmt(w.limitLeft, { n: hold.days, m: hold.limit })) : "";
  const lastDay = work.moves.length ? work.moves[work.moves.length - 1].onDay.toISOString().slice(0, 10) : "";
  const year = (d: Date) => d.toISOString().slice(0, 4);
  const dm = (d: Date) => dmy(d.toISOString().slice(0, 10)).slice(0, 5);
  const stagesPart = (
    <>
          <StagePlanner
            workId={work.id}
            version={work.version}
            ahead={planStages}
            done={donePlans}
            addable={addable}
            slots={slotsBefore(d.list, ahead).map((s) => ({ id: s.id, name: s.name }))}
            skipped={skipped}
            officers={officers.map((o) => ({ id: o.id, name: officerLabel(o) }))}
            plannedText={plannedText}
            overText={overText}
            past={work.moves.map((m) => {
              const isCur = m.id === cur?.id;
              const added = m.extensions.reduce((a, x) => a + x.days, 0);
              const s = isCur ? status : "done";
              return (
                <div key={m.id} className={`work-e ${statusClass(s)}`}>
                  <time>
                    {dm(m.onDay)}
                    <small>{year(m.onDay)}</small>
                  </time>
                  <i className="nd" aria-hidden="true" />
                  <div className="cd">
                    <b>{m.stage.name}</b>
                    <small>{[officersOf(m).map(officerLabel).join(", "), m.note, added ? fmt(w.added, { n: added }) : null, m.byName ? fmt(w.by, { name: shown(m.byId, m.byName) ?? "" }) : null].filter(Boolean).join(" · ") || "–"}</small>
                  </div>
                </div>
              );
            })}
          />
          {hold ? null : <p className="note">{heldText(hold, t)}</p>}
    </>
  );
  const detailsPart = (
          <ListBox>
            {work.todos.map((x) => (
              <ListRow
                key={x.id}
                href={x.programme ? `/programmes/${x.programme.id}?tab=promises` : "/todo"}
                icon="todo"
                title={x.text}
                note={x.programme ? `${fmt(t.todo.at, { title: x.programme.title })}, ${dmy(istDateKey(x.programme.startsAt))}` : w.fromTodoMade}
              />
            ))}
            <div className="list-row">
              <span>
                <b>{w.fy}</b>
                <small>{fyLabel(work.fy)}</small>
              </span>
            </div>
            {work.followUpOn ? (
              <div className="list-row">
                <span>
                  <b>{w.followUp}</b>
                  <small>{dmy(work.followUpOn.toISOString().slice(0, 10))}</small>
                </span>
              </div>
            ) : null}
            {work.responsible ? (
              <div className="list-row">
                <span>
                  <b>{w.responsible}</b>
                  <small>{work.responsible.name}</small>
                </span>
              </div>
            ) : null}
            {work.area ? (
              <div className="list-row">
                <span>
                  <b>{w.areaLabel}</b>
                  <small>{work.area === "sc" ? w.areas.sc : w.areas.st}</small>
                </span>
              </div>
            ) : null}
            {work.esakshi || (member && showsDelhi(member.post)) ? (
              <div className="list-row">
                <span>
                  <b>{w.esakshi}</b>
                  <small>
                    {work.esakshi ?? "–"}
                    {" · "}
                    <a href="https://mplads.mospi.gov.in/" target="_blank" rel="noopener noreferrer">
                      {w.openEsakshi}
                    </a>
                  </small>
                </span>
              </div>
            ) : null}
            {work.note ? (
              <div className="list-row">
                <span>
                  <b>{w.note}</b>
                  <small>{work.note}</small>
                </span>
              </div>
            ) : null}
            <ListRow href={`/fund/work/${id}/history`} icon="history" tone="violet" title={t.itemHistory.title} note={t.itemHistory.row} />
          </ListBox>
  );
  const docsPart = (
    <>
          <SectionTitle
            action={
              <UploadSheet
                action={submitWorkFile}
                values={{ workId: work.id }}
                accept="application/pdf,image/jpeg,image/png,image/webp"
                title={w.addDoc}
                hint={w.docHint}
                submit={w.upload}
                working={w.uploading}
                close={w.cancel}
                opener={w.addDoc}
                openerClass="head-link press"
              />
            }
          >
            {w.docs}
          </SectionTitle>
          {work.files.length === 0 ? (
            <p className="note">{w.noDocs}</p>
          ) : (
            <ListBox>
              {work.files.map((f) => (
                <a key={f.id} className="list-row work-doc" href={`/api/files/${f.id}`} target="_blank" rel="noopener">
                  <span>
                    <b>{f.fileName}</b>
                    <small>
                      {f.contentType === "application/pdf" ? "PDF" : f.contentType === "image/png" ? "PNG" : "JPG"} · {Math.max(1, Math.round(f.sizeBytes / 1024))} KB · {dmy(istDateKey(f.createdAt))}
                    </small>
                  </span>
                </a>
              ))}
            </ListBox>
          )}
    </>
  );
  return (
    <>
      <PageHeader
        title={work.category.name}
        leading={<BackLink href={`/fund/category/${work.category.id}` as Route} label={t.common.back} />}
        trailing={
          <>
            <Link href={`/fund/work/${id}/edit` as Route} className="icon-btn press" aria-label={w.edit} title={w.edit}>
              <Icon name="edit" />
            </Link>
            <RemoveWorkSheet id={work.id} version={work.version} name={work.name} />
          </>
        }
      />
      <PageBody>
        <div className="work-page">
          <h2 className="work-title">{work.name}</h2>
          <span className={`work-pill ${statusClass(status)}`}>{stateWord}</span>
          <div className="fund-kv">
            <span>
              {w.amount}
              <b>{rupees(Number(work.sanctioned))}</b>
            </span>
            <span>
              {w.spent}
              <b>{rupees(Number(work.spent))}</b>
            </span>
            <span>
              {w.place}
              <b>{work.place ?? "–"}</b>
            </span>
          </div>

          {hold && hold.state !== "done" && cur ? (
            <div className={`work-hold ${statusClass(status)}`}>
              <small>{kicker}</small>
              {holders.length ? holders.map((o) => <b key={o.id}>{officerLabel(o)}</b>) : <b>{cur.stage.name}</b>}
              <p>{[...new Set(holders.map((o) => o.office)), holders.length ? cur.stage.name : null, limitText].filter(Boolean).join(" · ")}</p>
              {inElection(today, election) ? <p>{w.electionDays}</p> : null}
              <div className="work-acts">
                {holders.map((o) =>
                  o.phone ? (
                    <CallLink key={o.id} phone={o.phone} className="">
                      {holders.length > 1 ? `${w.call}: ${o.name}` : w.call}
                    </CallLink>
                  ) : null,
                )}
                <AddDaysSheet workId={work.id} moveId={cur.id} shown={hold.move.added} />
                {map ? (
                  <a href={map} target="_blank" rel="noopener noreferrer">
                    {w.map}
                  </a>
                ) : null}
              </div>
            </div>
          ) : null}

          <Panels
            label={work.name}
            first={typeof tab === "string" ? tab : undefined}
            panels={[
              { key: "stages", label: w.stages, content: stagesPart },
              { key: "details", label: w.details, content: detailsPart },
              { key: "docs", label: w.docs, count: work.files.length, content: docsPart },
            ]}
          />
        </div>
        {moveStages.length ? (
          <FileMovedSheet
            workId={work.id}
            was={cur?.id ?? ""}
            stages={moveStages}
            officers={officers.map((o) => ({ id: o.id, name: officerLabel(o) }))}
            stageId={nextStage}
            officerIds={holders.map((o) => o.id)}
            planned={plannedOfficers}
            today={today}
            minDay={lastDay}
            spent={rupees(Number(work.spent))}
          />
        ) : null}
      </PageBody>
    </>
  );
});
