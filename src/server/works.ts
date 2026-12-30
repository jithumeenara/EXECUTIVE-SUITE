import "server-only";
import { sameText } from "@/lib/people";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { amountOf, cleanText, dayOf, esakshiOf, extraDaysOf, isUnique } from "@/lib/fund-input";
import { fyOf, rupees, termYears } from "@/lib/fund-sums";
import { categoryStages, makeRoom, planMode, slotsBefore, workStages } from "@/lib/stage-list";
import { MOVE_OFFICERS, officerNames, type OfficerPicks } from "@/lib/officers";
import { todayKey } from "@/lib/time";
import { limitDay } from "@/lib/work-rules";
import { inApp, loginId, settleAlerts, type Doer } from "@/server/alert-settle";
import { audit } from "@/server/audit";
import { pickOfficers } from "@/server/officer-picks";
import { getMember } from "@/server/member";
import { isFinished, promisesFollow } from "@/server/promises";
import { readPlace } from "@/server/places";

// Works of a fund (REBUILD.md 6.5, 6.6): every office login. A work is never deleted: it is taken
// off (removedAt) and its history stays. "File moved" adds a row and never changes an old one; the
// day count starts again on every move, and added days lengthen only the hold they were added to.
// Each form posts what it showed (version, the move it showed), so a second tap or an old page
// changes nothing.

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
const STAGE = { id: true, name: true, position: true, mark: true, usual: true } as const;

/** The stages in use, a category's own list (empty: the usual ones) and one work's own changes. */
export async function stageData(db: Tx | typeof prisma, categoryId: string, workId?: string) {
  const active = await db.workStage.findMany({ where: { active: true }, orderBy: [{ position: "asc" }, { name: "asc" }], select: STAGE });
  const own = (await db.fundCategoryStage.findMany({ where: { categoryId }, orderBy: { position: "asc" }, select: { stageId: true } })).map((r) => r.stageId);
  const plan = workId ? await db.workStagePlan.findMany({ where: { workId }, select: { stageId: true, mode: true, expectedOn: true, amount: true } }) : [];
  return { active, own, plan, list: workStages(active, own, plan), usual: categoryStages(active, own) };
}

/** The officers of a new move: the first also stands on the move itself. */
const officerRows = (list: { id: string }[]) => ({ officerId: list[0]?.id ?? null, officers: { create: list.map((o, position) => ({ officerId: o.id, position })) } });

const dbDay = (d: string) => new Date(`${d}T00:00:00Z`);
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

export interface WorkInput {
  id?: string;
  version?: string;
  categoryId: unknown;
  name: unknown;
  sanctioned: unknown;
  spent: unknown;
  place: unknown;
  placeWas?: unknown;
  fy: unknown;
  since: unknown;
  stageId?: unknown;
  officers?: OfficerPicks;
  area: unknown;
  esakshi: unknown;
  followUpOn: unknown;
  responsibleId: unknown;
  note: unknown;
  /** The promise on To do this new work is made from. */
  todoId?: string;
}

/** Adds or changes a work; a new one answers with its id. */
export async function saveWork(by: CurrentUser, input: WorkInput): Promise<{ r: ActionResult; id?: string }> {
  const member = await getMember();
  if (!member) return { r: refuse("memberFirst") };
  const today = todayKey();
  const editing = typeof input.id === "string" && input.id !== "";
  // After the term, works stay open and visible; adding new ones is refused (REBUILD.md 6.4a).
  if (!editing && today > member.to) return { r: refuse("termOver") };
  if (typeof input.categoryId !== "string" || !input.categoryId) return { r: refuse("categoryMissing", ["categoryId"]) };
  const name = cleanText(input.name, 200);
  if (!name) return { r: refuse("nameMissing", ["name"]) };
  if (name.length > 200) return { r: refuse("invalid", ["name"]) };
  const sanctioned = amountOf(input.sanctioned);
  if (sanctioned === null || sanctioned === "bad") return { r: refuse("badAmount", ["sanctioned"]) };
  const spentTyped = amountOf(input.spent);
  if (spentTyped === "bad") return { r: refuse("badAmount", ["spent"]) };
  const fy = Number(input.fy);
  if (!termYears(member.from, member.to).includes(fy)) return { r: refuse("fyWrong", ["fy"]) };
  const since = input.since === "" || input.since === undefined ? today : dayOf(input.since);
  if (!since) return { r: refuse("invalid", ["since"]) };
  const area = input.area === "sc" || input.area === "st" ? input.area : null;
  if (input.area && input.area !== "none" && !area) return { r: refuse("invalid", ["area"]) };
  const esakshi = esakshiOf(input.esakshi);
  if (esakshi === "bad") return { r: refuse("esakshiWrong", ["esakshi"]) };
  const followUpOn = input.followUpOn ? dayOf(input.followUpOn) : null;
  if (input.followUpOn && !followUpOn) return { r: refuse("invalid", ["followUpOn"]) };
  const responsibleId = typeof input.responsibleId === "string" && input.responsibleId ? input.responsibleId : null;
  const note = cleanText(input.note, 1000) || null;
  if (note && note.length > 1000) return { r: refuse("invalid", ["note"]) };
  const placeText = cleanText(input.place, 500) || null;
  if (placeText && placeText.length > 500) return { r: refuse("invalid", ["place"]) };
  const keepPlace = editing && placeText === (cleanText(input.placeWas, 500) || null);
  // A Google Maps link is read before the transaction (it may take a few seconds).
  const place = keepPlace ? null : await readPlace(placeText, by.id);
  if (place && !place.ok) return { r: refuse(place.say, ["place"]) };
  const found = place?.ok ? place.found : null;

  return prisma.$transaction(async (tx) => {
    const [cat] = await tx.$queryRaw<{ name: string; fundName: string }[]>`
      SELECT c."name", f."name" AS "fundName" FROM "fund_categories" c JOIN "funds" f ON f."id" = c."fundId" WHERE c."id" = ${input.categoryId as string}::uuid FOR SHARE OF c`;
    // Read again: while the category was waited for, its fund may have been switched off or deleted.
    const fund = cat && (await tx.fund.count({ where: { active: true, removedAt: null, categories: { some: { id: input.categoryId as string } } } }));
    if (!cat || !fund) return { r: refuse("categoryMissing", ["categoryId"]) };
    if (responsibleId) {
      const [p] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "people" WHERE "id" = ${responsibleId}::uuid AND "active" FOR SHARE`;
      if (!p) return { r: refuse("tripChoiceGone", ["responsibleId"]) };
    }
    const fields = {
      categoryId: input.categoryId as string,
      name,
      fy,
      since: dbDay(since),
      sanctioned: BigInt(sanctioned),
      area,
      esakshi,
      followUpOn: followUpOn ? dbDay(followUpOn) : null,
      responsibleId,
      note,
      ...(keepPlace ? {} : { place: found?.name ?? null, latitude: found?.latitude ?? null, longitude: found?.longitude ?? null }),
    };

    if (!editing) {
      const stageId = typeof input.stageId === "string" && input.stageId ? input.stageId : null;
      let mark: string | null = null;
      const stages = await tx.workStage.count({ where: { active: true } });
      if (stages > 0 && !stageId) return { r: refuse("stageMissing", ["stageId"]) };
      if (stageId) {
        const [s] = await tx.$queryRaw<{ id: string; mark: string | null }[]>`SELECT "id", "mark" FROM "work_stages" WHERE "id" = ${stageId}::uuid AND "active" FOR SHARE`;
        if (!s || !(await stageData(tx, fields.categoryId)).list.some((x) => x.id === stageId)) return { r: refuse("tripChoiceGone", ["stageId"]) };
        mark = s.mark;
      }
      // The same work sent twice within two minutes (a second tap, a retry) is added once.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"work-add:" + fields.categoryId + ":" + name.toLowerCase()}))`;
      const twin = await tx.work.findFirst({ where: { categoryId: fields.categoryId, name: sameText(name), createdById: by.id, removedAt: null, createdAt: { gte: new Date(Date.now() - 120_000) } }, select: { id: true } });
      if (twin && !input.todoId) return { r: done("workAdded"), id: twin.id };
      if (input.todoId) {
        // Locked, so two people cannot make two works from one promise.
        await tx.$queryRaw`SELECT "id" FROM "todos" WHERE "id" = ${input.todoId}::uuid FOR UPDATE`;
        const d = await tx.todo.findUnique({ where: { id: input.todoId }, select: { doneAt: true, workId: true, work: { select: { removedAt: true } } } });
        // The second tap finds the promise tied to the work of the first; another work of that name is another one.
        if (twin && d?.workId === twin.id) return { r: done("workAdded"), id: twin.id };
        if (!d || d.doneAt || (d.work && !d.work.removedAt)) return { r: refuse("todoTaken", ["todoId"]) };
      }
      const picked = await pickOfficers(tx, by, stageId && input.officers ? input.officers : { ids: [], fresh: [] });
      if (!picked.ok) return { r: picked.r };
      const w = await tx.work.create({
        data: {
          ...fields,
          place: found?.name ?? null,
          latitude: found?.latitude ?? null,
          longitude: found?.longitude ?? null,
          spent: BigInt(spentTyped ?? 0),
          createdById: by.id,
          updatedById: by.id,
          ...(stageId ? { moves: { create: { stageId, ...officerRows(picked.list), onDay: dbDay(today), spent: spentTyped === null ? null : BigInt(spentTyped), byId: by.id, byName: by.name } } } : {}),
        },
        select: { id: true },
      });
      await audit(tx, actorOf(by), "app", {
        action: "work.create",
        entityType: "work",
        entityId: w.id,
        summary: `Work added to ${cat.fundName} · ${cat.name}: ${name}, ${rupees(sanctioned)}`.slice(0, 500),
        after: { name, sanctioned: rupees(sanctioned), spent: rupees(spentTyped ?? 0), fy, since, area, esakshi, place: found?.name ?? null },
      });
      if (input.todoId) {
        const d = await tx.todo.update({ where: { id: input.todoId }, data: { workId: w.id }, select: { text: true } });
        await audit(tx, actorOf(by), "app", { action: "todo.work", entityType: "todo", entityId: input.todoId, summary: `Work made from “${d.text}”: ${name}`.slice(0, 500), after: { workId: w.id } });
        if (isFinished(mark)) await promisesFollow(tx, w.id, true, inApp(by));
      }
      return { r: done("workAdded"), id: w.id };
    }

    const id = input.id as string;
    const [cur] = await tx.$queryRaw<{ name: string; categoryId: string; sanctioned: bigint; fy: number; since: Date; area: string | null; esakshi: string | null; place: string | null; followUpOn: Date | null; responsibleId: string | null; note: string | null; version: number; removedAt: Date | null }[]>`
      SELECT "name", "categoryId", "sanctioned", "fy", "since", "area", "esakshi", "place", "followUpOn", "responsibleId", "note", "version", "removedAt" FROM "works" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!cur || cur.removedAt) return { r: refuse("gone") };
    if (String(cur.version) !== String(input.version)) return { r: refuse("stale") };
    const was = { name: cur.name, categoryId: cur.categoryId, sanctioned: rupees(Number(cur.sanctioned)), fy: cur.fy, since: dayKey(cur.since), area: cur.area, esakshi: cur.esakshi, place: cur.place, followUpOn: cur.followUpOn ? dayKey(cur.followUpOn) : null, responsibleId: cur.responsibleId, note: cur.note ? "given" : null };
    const now = { name, categoryId: fields.categoryId, sanctioned: rupees(sanctioned), fy, since, area, esakshi, place: keepPlace ? cur.place : (found?.name ?? null), followUpOn, responsibleId, note: note ? "given" : null };
    const before: Record<string, string | number | null> = {};
    const after: Record<string, string | number | null> = {};
    for (const k of Object.keys(now) as (keyof typeof now)[]) {
      if (was[k] !== now[k]) {
        before[k] = was[k];
        after[k] = now[k];
      }
    }
    if (Object.keys(after).length === 0 && cur.note === note) return { r: done("saved") };
    await tx.work.update({ where: { id }, data: { ...fields, version: { increment: 1 }, updatedById: by.id } });
    await audit(tx, actorOf(by), "app", { action: "work.update", entityType: "work", entityId: id, summary: `Work changed: ${name}`.slice(0, 500), before, after });
    return { r: done("saved") };
  });
}

export interface MoveInput {
  workId: string;
  /** The move the page showed as the latest, or "" when it showed none. */
  was: string;
  stageId: unknown;
  /** Not given (Telegram): the officers planned for that stage. */
  officers?: OfficerPicks;
  day: unknown;
  spent: unknown;
  note: unknown;
}

/** "File moved": a new row with stage, officer, date, spent so far, note and who recorded it. */
export const moveFile = (by: CurrentUser, input: MoveInput) => prisma.$transaction((tx) => moveFileIn(tx, inApp(by), input, by));

/** The same inside a transaction, for the app and Telegram alike; it answers the open alerts about the file. */
export async function moveFileIn(tx: Tx, d: Doer, input: MoveInput, by: CurrentUser | null = null): Promise<ActionResult> {
  if (typeof input.stageId !== "string" || !input.stageId) return refuse("stageMissing", ["stageId"]);
  const today = todayKey();
  const day = input.day === "" || input.day === undefined ? today : dayOf(input.day);
  if (!day) return refuse("invalid", ["day"]);
  if (day > today) return refuse("dayInFuture", ["day"]);
  const spent = amountOf(input.spent);
  if (spent === "bad") return refuse("badAmount", ["spent"]);
  const note = cleanText(input.note, 500) || null;
  if (note && note.length > 500) return refuse("invalid", ["note"]);
  const [w] = await tx.$queryRaw<{ name: string; categoryId: string; spent: bigint; removedAt: Date | null }[]>`SELECT "name", "categoryId", "spent", "removedAt" FROM "works" WHERE "id" = ${input.workId}::uuid FOR UPDATE`;
  if (!w || w.removedAt) return refuse("gone");
  const last = await tx.workMove.findFirst({ where: { workId: input.workId }, orderBy: [{ onDay: "desc" }, { createdAt: "desc" }], select: { id: true, onDay: true, stageId: true, stage: { select: { name: true } }, ...MOVE_OFFICERS } });
  // A second tap, or a page that showed an older move, changes nothing.
  if ((last?.id ?? "") !== input.was) return refuse("stale");
  if (last && day < dayKey(last.onDay)) return refuse("dayBeforeLast", ["day"]);
  const [s] = await tx.$queryRaw<{ name: string; mark: string | null }[]>`SELECT "name", "mark" FROM "work_stages" WHERE "id" = ${input.stageId as string}::uuid AND "active" FOR SHARE`;
  if (!s) return refuse("tripChoiceGone", ["stageId"]);
  // Only a stage of this work; the one it is at now stays possible (another officer, same stage).
  if (input.stageId !== last?.stageId && !(await stageData(tx, w.categoryId, input.workId)).list.some((x) => x.id === input.stageId)) return refuse("tripChoiceGone", ["stageId"]);
  const picks = input.officers ?? { ids: (await tx.workStageOfficer.findMany({ where: { workId: input.workId, stageId: input.stageId, officer: { active: true } }, orderBy: { position: "asc" }, select: { officerId: true } })).map((x) => x.officerId), fresh: [] };
  const picked = await pickOfficers(tx, by, picks);
  if (!picked.ok) return picked.r;
  const officerName = picked.list.map((o) => o.name).join(", ") || null;
  await tx.workMove.create({ data: { workId: input.workId, stageId: input.stageId as string, ...officerRows(picked.list), onDay: dbDay(day), spent: spent === null ? null : BigInt(spent), note, byId: loginId(d), byName: d.actor.name } });
  await tx.work.update({ where: { id: input.workId }, data: { ...(spent === null ? {} : { spent: BigInt(spent) }), version: { increment: 1 }, updatedById: loginId(d) } });
  await audit(tx, d.actor, d.via, {
    action: "work.move",
    entityType: "work",
    entityId: input.workId,
    summary: `File moved: ${w.name} → ${s.name}${officerName ? `, ${officerName}` : ""}`.slice(0, 500),
    before: last ? { stage: last.stage.name, officer: officerNames(last), spent: rupees(Number(w.spent)) } : undefined,
    after: { stage: s.name, officer: officerName, day, spent: spent === null ? rupees(Number(w.spent)) : rupees(spent), note: note ? "given" : null },
  });
  await settleAlerts(tx, { workId: input.workId }, ["fileStuck", "fileStill"], d, { type: "moved", facts: { movedTo: s.name } });
  await promisesFollow(tx, input.workId, isFinished(s.mark), d);
  return done("fileMoved");
}

export interface StagePlanInput {
  workId: string;
  /** The work's version the page showed. */
  version: unknown;
  stageId: string;
  /** "1": this work goes through the stage; "0": it does not. */
  use: unknown;
  expectedOn: unknown;
  amount: unknown;
  /** Given only by the sheet that shows the officers. */
  officers?: OfficerPicks;
  /** A stage typed here for the first time, in place of `stageId`. */
  fresh?: NewStage;
}

export interface NewStage {
  name: string;
  days: number;
  /** The stage it stands before; "" = at the end. */
  before: string;
  /** For every work, else for this one alone. */
  all: boolean;
}

/** One work's own word on a stage: add or skip it, an expected date, an amount (an instalment). */
export async function saveStagePlan(by: CurrentUser, input: StagePlanInput): Promise<ActionResult> {
  if (input.use !== "1" && input.use !== "0") return refuse("invalid");
  const use = input.use === "1";
  if (input.fresh && !use) return refuse("invalid");
  const expectedOn = input.expectedOn ? dayOf(input.expectedOn) : null;
  if (input.expectedOn && !expectedOn) return refuse("invalid", ["expectedOn"]);
  const amount = amountOf(input.amount);
  if (amount === "bad") return refuse("badAmount", ["amount"]);
  const fresh = input.fresh;
  const run = async (tx: Tx): Promise<ActionResult> => {
    // A new stage for all works also goes into the categories' own lists: they are held before the work, as in saveWork.
    if (fresh) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('work-stages'))`;
    const lists = fresh?.all ? await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "fund_categories" c WHERE EXISTS (SELECT 1 FROM "fund_category_stages" x WHERE x."categoryId" = c."id") ORDER BY "id" FOR UPDATE` : [];
    const [w] = await tx.$queryRaw<{ name: string; categoryId: string; version: number; removedAt: Date | null }[]>`SELECT "name", "categoryId", "version", "removedAt" FROM "works" WHERE "id" = ${input.workId}::uuid FOR UPDATE`;
    if (!w || w.removedAt) return refuse("gone");
    if (String(w.version) !== String(input.version)) return refuse("stale");
    if (fresh) {
      const made = await newStage(tx, by, w.categoryId, input.workId, fresh, lists.map((c) => c.id));
      if (typeof made !== "string") return made;
      input = { ...input, stageId: made };
    }
    const [s] = await tx.$queryRaw<{ name: string; mark: string | null }[]>`SELECT "name", "mark" FROM "work_stages" WHERE "id" = ${input.stageId}::uuid AND "active" FOR SHARE`;
    if (!s) return refuse("tripChoiceGone", ["stageId"]);
    if (!use && s.mark) return refuse("stageMarked");
    const d = await stageData(tx, w.categoryId, input.workId);
    const mode = planMode(d.usual.some((x) => x.id === input.stageId), use);
    const key = { workId_stageId: { workId: input.workId, stageId: input.stageId } };
    const cur = d.plan.find((p) => p.stageId === input.stageId) ?? null;
    // Nothing of its own left to say: no row. A skipped stage has no date or amount.
    const day = use ? expectedOn : null;
    const sum = use ? amount : null;
    const picked = await pickOfficers(tx, by, use && input.officers ? input.officers : { ids: [], fresh: [] });
    if (!picked.ok) return picked.r;
    if (mode === null || (mode === "usual" && !day && sum === null)) {
      if (cur) await tx.workStagePlan.delete({ where: key });
    } else {
      const data = { mode, expectedOn: day ? dbDay(day) : null, amount: sum === null ? null : BigInt(sum), updatedById: by.id };
      await tx.workStagePlan.upsert({ where: key, create: { workId: input.workId, stageId: input.stageId, ...data }, update: data });
    }
    await tx.work.update({ where: { id: input.workId }, data: { version: { increment: 1 }, updatedById: by.id } });
    const wasOfficers = await tx.workStageOfficer.findMany({ where: { workId: input.workId, stageId: input.stageId }, orderBy: { position: "asc" }, select: { officer: { select: { name: true } } } });
    if (input.officers || !use) {
      await tx.workStageOfficer.deleteMany({ where: { workId: input.workId, stageId: input.stageId } });
      if (picked.list.length) await tx.workStageOfficer.createMany({ data: picked.list.map((o, position) => ({ workId: input.workId, stageId: input.stageId, officerId: o.id, position })) });
    }
    const say = (m: string | null, on: string | null, a: number | null) => ({ use: m, expectedOn: on, amount: a === null ? null : rupees(a) });
    await audit(tx, actorOf(by), "app", {
      action: "work.stage",
      entityType: "work",
      entityId: input.workId,
      summary: `Stage of ${w.name}: ${s.name}${mode === "added" ? " added" : mode === "skipped" ? " skipped" : ""}`.slice(0, 500),
      before: cur || wasOfficers.length ? { ...say(cur?.mode ?? null, cur?.expectedOn ? dayKey(cur.expectedOn) : null, cur?.amount == null ? null : Number(cur.amount)), officer: wasOfficers.map((o) => o.officer.name).join(", ") || null } : undefined,
      after: { stage: s.name, ...say(mode, day, sum), ...(input.officers || !use ? { officer: picked.list.map((o) => o.name).join(", ") || null } : {}) },
    });
    return done(fresh ? "stageAdded" : "saved");
  };
  try {
    return await prisma.$transaction(async (tx) => {
      const r = await run(tx);
      // A refusal after the new stage was written takes it back too.
      if (fresh && !r.ok) throw new Refusal(r);
      return r;
    });
  } catch (err) {
    if (err instanceof Refusal) return err.answer;
    if (fresh && isUnique(err)) return refuse("stageNameTaken", ["newStage"]);
    throw err;
  }
}

class Refusal extends Error {
  constructor(readonly answer: ActionResult) {
    super("refused");
  }
}

/** Makes the stage typed on a work's page, in its place. Its id, or the refusal. */
async function newStage(tx: Tx, by: CurrentUser, categoryId: string, workId: string, f: NewStage, ownLists: string[]): Promise<string | ActionResult> {
  const d = await stageData(tx, categoryId, workId);
  const before = f.before || null;
  // The stage it was to stand before is not in the list any more, or in another order.
  if (before && !slotsBefore(d.list, d.list.filter((s) => s.id === before)).length) return refuse("stale", ["before"]);
  const { at, moved } = makeRoom(await tx.workStage.findMany({ select: STAGE }), before);
  for (const m of moved) await tx.workStage.update({ where: { id: m.id }, data: { position: m.position } });
  const s = await tx.workStage.create({ data: { name: f.name, alertDays: f.days, usual: f.all, position: at, createdById: by.id, updatedById: by.id }, select: STAGE });
  for (const id of ownLists) {
    const own = await tx.fundCategoryStage.findMany({ where: { categoryId: id }, orderBy: { position: "asc" }, select: { stageId: true, stage: { select: { position: true } } } });
    // One that is not in this list: by the order of all stages.
    const there = own.findIndex((x) => x.stageId === before);
    const i = there >= 0 || !before ? there : own.findIndex((x) => x.stage.position > at);
    const ids = own.map((x) => x.stageId);
    ids.splice(i < 0 ? ids.length : i, 0, s.id);
    await tx.fundCategoryStage.deleteMany({ where: { categoryId: id } });
    await tx.fundCategoryStage.createMany({ data: ids.map((stageId, position) => ({ categoryId: id, stageId, position })) });
    await tx.fundCategory.update({ where: { id }, data: { version: { increment: 1 }, updatedById: by.id } });
  }
  await audit(tx, actorOf(by), "app", { action: "stage.create", entityType: "work_stage", entityId: s.id, summary: `Stage added${f.all ? " for all works" : " for one work"}: ${f.name}`, after: { name: f.name, alertDays: f.days, usual: f.all } });
  return s.id;
}

/** Adds days to the hold the page showed. `shown` is the number of added days the page showed. */
export async function addHoldDays(by: CurrentUser, workId: string, moveId: string, shown: unknown, daysText: unknown): Promise<ActionResult> {
  const days = extraDaysOf(daysText);
  if (days === null) return refuse("daysWrong", ["days"]);
  return prisma.$transaction((tx) => addHoldDaysIn(tx, inApp(by), workId, moveId, shown, days));
}

/**
 * The same inside a transaction, for the app and Telegram alike; it answers the open alerts about
 * the file. `asked` is what the person said when it is not the number added (Telegram: "3 more days"
 * counts from today, so the days already over are added too).
 */
export async function addHoldDaysIn(tx: Tx, d: Doer, workId: string, moveId: string, shown: unknown, days: number, asked = days): Promise<ActionResult> {
  const [w] = await tx.$queryRaw<{ name: string; removedAt: Date | null }[]>`SELECT "name", "removedAt" FROM "works" WHERE "id" = ${workId}::uuid FOR UPDATE`;
  if (!w || w.removedAt) return refuse("gone");
  const last = await tx.workMove.findFirst({ where: { workId }, orderBy: [{ onDay: "desc" }, { createdAt: "desc" }], select: { id: true, onDay: true, stage: { select: { name: true, mark: true, alertDays: true } }, extensions: { select: { days: true } } } });
  // A finished work waits for nobody: there is no hold to lengthen.
  if (!last || last.stage.mark === "finished" || last.stage.mark === "billPassed") return refuse("noOpenHold");
  const added = last.extensions.reduce((a, x) => a + x.days, 0);
  if (last.id !== moveId || String(added) !== String(shown)) return refuse("stale");
  // One entry holds at most 365 days (work_extensions_days_check).
  for (let rest = days; rest > 0; rest -= 365) await tx.workExtension.create({ data: { moveId, days: Math.min(rest, 365), byId: loginId(d), byName: d.actor.name } });
  await tx.work.update({ where: { id: workId }, data: { version: { increment: 1 } } });
  const election = (await tx.electionPeriod.findMany({ select: { fromDay: true, toDay: true } })).map((p) => ({ from: dayKey(p.fromDay), to: dayKey(p.toDay) }));
  const until = limitDay(dayKey(last.onDay), last.stage.alertDays + added + days, election);
  await settleAlerts(tx, { workId }, ["fileStuck", "fileStill"], d, { type: "later", value: asked, facts: { until } });
  await audit(tx, d.actor, d.via, { action: "work.days", entityType: "work", entityId: workId, summary: `Days added: ${w.name}, ${last.stage.name}, +${days}`.slice(0, 500), after: { days, total: added + days, until } });
  return done("daysAdded");
}

/** Takes a work off the fund; its history stays. */
export async function removeWork(by: CurrentUser, id: string, version: unknown): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    const [w] = await tx.$queryRaw<{ name: string; version: number; removedAt: Date | null; sanctioned: bigint }[]>`SELECT "name", "version", "removedAt", "sanctioned" FROM "works" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!w) return refuse("gone");
    if (w.removedAt) return done("workRemoved");
    if (String(w.version) !== String(version)) return refuse("stale");
    await tx.work.update({ where: { id }, data: { removedAt: new Date(), removedById: by.id, version: { increment: 1 }, updatedById: by.id } });
    await audit(tx, actorOf(by), "app", { action: "work.remove", entityType: "work", entityId: id, summary: `Work taken off: ${w.name}, ${rupees(Number(w.sanctioned))}`.slice(0, 500) });
    // Its promise is open again.
    await promisesFollow(tx, id, false, inApp(by));
    return done("workRemoved");
  });
}

/** The current financial year and the term's years, for the work form. */
export function workYears(term: { from: string; to: string }, today: string) {
  const years = termYears(term.from, term.to);
  const now = fyOf(today);
  return { years, chosen: years.includes(now) ? now : years[years.length - 1] };
}
