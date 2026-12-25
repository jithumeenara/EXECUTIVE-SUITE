import "server-only";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { FIELD, sealField } from "@/lib/field-crypto";
import { alertDaysOf, cleanText, isUnique } from "@/lib/fund-input";
import { PHONE_RE } from "@/lib/people";
import { STARTING_STAGES, isStageMark } from "@/lib/work-rules";
import { audit } from "@/server/audit";

// Stages and officers (REBUILD.md 6.6, DECISIONS.md 2): every office login. Never deleted, only
// switched off, so old file moves keep their names. Each of the five marks the rules count from
// stays on some stage once it is given: it can move to another stage, never be dropped.

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
const lockStages = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('work-stages'))`;

/** Adds the nine usual stages, named in the caller's language, when there are no stages yet. */
export async function addStartingStages(by: CurrentUser, names: Record<string, string>): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    await lockStages(tx);
    if ((await tx.workStage.count()) > 0) return refuse("stagesThere");
    for (const [i, s] of STARTING_STAGES.entries()) {
      await tx.workStage.create({ data: { name: names[s.key] ?? s.key, position: i, alertDays: s.days, mark: s.mark ?? null, createdById: by.id, updatedById: by.id } });
    }
    await audit(tx, actorOf(by), "app", { action: "stage.start", entityType: "work_stage", summary: "The nine usual stages added", after: { stages: STARTING_STAGES.map((s) => names[s.key] ?? s.key).join(", ") } });
    return done("stagesAdded");
  });
}

export interface StageInput {
  id?: string;
  version?: string;
  name: unknown;
  alertDays: unknown;
  mark: unknown;
}

export async function saveStage(by: CurrentUser, input: StageInput): Promise<ActionResult> {
  const name = cleanText(input.name, 120);
  if (!name) return refuse("nameMissing", ["name"]);
  if (name.length > 120) return refuse("invalid", ["name"]);
  const days = alertDaysOf(input.alertDays);
  if (days === null) return refuse("daysWrong", ["alertDays"]);
  const mark = input.mark === "" || input.mark === undefined ? null : input.mark;
  if (mark !== null && !isStageMark(mark)) return refuse("invalid", ["mark"]);
  try {
    return await prisma.$transaction(async (tx) => {
      await lockStages(tx);
      // The mark moves here from the stage that had it.
      const other = mark ? await tx.workStage.findFirst({ where: { mark, ...(input.id ? { NOT: { id: input.id } } : {}) }, select: { id: true, name: true } }) : null;
      if (!input.id) {
        if (other) await tx.workStage.update({ where: { id: other.id }, data: { mark: null, version: { increment: 1 }, updatedById: by.id } });
        const position = await tx.workStage.count();
        const s = await tx.workStage.create({ data: { name, alertDays: days, mark, position, createdById: by.id, updatedById: by.id }, select: { id: true } });
        await audit(tx, actorOf(by), "app", { action: "stage.create", entityType: "work_stage", entityId: s.id, summary: `Stage added: ${name}${other ? ` (mark ${mark} moved from ${other.name})` : ""}`, after: { name, alertDays: days, mark } });
        return done("stageAdded");
      }
      const [cur] = await tx.$queryRaw<{ name: string; alertDays: number; mark: string | null; version: number; active: boolean }[]>`SELECT "name", "alertDays", "mark", "version", "active" FROM "work_stages" WHERE "id" = ${input.id}::uuid FOR UPDATE`;
      if (!cur) return refuse("gone");
      if (String(cur.version) !== String(input.version)) return refuse("stale");
      // A mark on a stage nobody can choose in "File moved" would leave no work able to finish.
      if (!cur.active && mark && mark !== cur.mark) return refuse("markOffStage", ["mark"]);
      // Dropping or swapping this stage's own mark would leave that mark on no stage.
      if (cur.mark && mark !== cur.mark) return refuse("markNeeded", ["mark"]);
      if (cur.name === name && cur.alertDays === days && cur.mark === mark) return done("saved");
      if (other) await tx.workStage.update({ where: { id: other.id }, data: { mark: null, version: { increment: 1 }, updatedById: by.id } });
      await tx.workStage.update({ where: { id: input.id }, data: { name, alertDays: days, mark, version: { increment: 1 }, updatedById: by.id } });
      await audit(tx, actorOf(by), "app", {
        action: "stage.update",
        entityType: "work_stage",
        entityId: input.id,
        summary: `Stage changed: ${name}${other ? ` (mark ${mark} moved from ${other.name})` : ""}`,
        before: { name: cur.name, alertDays: cur.alertDays, mark: cur.mark },
        after: { name, alertDays: days, mark },
      });
      return done("saved");
    });
  } catch (err) {
    if (isUnique(err)) return refuse("stageNameTaken", ["name"]);
    throw err;
  }
}

export async function switchStage(by: CurrentUser, id: string, active: boolean): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    await lockStages(tx);
    const [cur] = await tx.$queryRaw<{ name: string; active: boolean; mark: string | null }[]>`SELECT "name", "active", "mark" FROM "work_stages" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!cur) return refuse("gone");
    if (cur.active === active) return done(active ? "switchedOn" : "switchedOff");
    if (!active && cur.mark) return refuse("markNeeded");
    await tx.workStage.update({ where: { id }, data: { active, version: { increment: 1 }, updatedById: by.id } });
    await audit(tx, actorOf(by), "app", { action: active ? "stage.on" : "stage.off", entityType: "work_stage", entityId: id, summary: `Stage ${active ? "switched on" : "switched off"}: ${cur.name}`, before: { active: cur.active }, after: { active } });
    return done(active ? "switchedOn" : "switchedOff");
  });
}

/** `swapWith` is the neighbour the page showed in that direction ("" at the end): a repeated tap
 * finds another neighbour and is refused, so one tap moves a stage one place. */
export async function moveStage(by: CurrentUser, id: string, dir: "up" | "down", swapWith: string): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    await lockStages(tx);
    const all = await tx.workStage.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true } });
    const i = all.findIndex((s) => s.id === id);
    if (i < 0) return refuse("gone");
    const j = dir === "up" ? i - 1 : i + 1;
    if ((all[j]?.id ?? "") !== swapWith) return refuse("stale");
    if (j < 0 || j >= all.length) return done();
    [all[i], all[j]] = [all[j], all[i]];
    for (const [k, s] of all.entries()) await tx.workStage.update({ where: { id: s.id }, data: { position: k } });
    await audit(tx, actorOf(by), "app", { action: "stage.order", entityType: "work_stage", entityId: id, summary: `Stages reordered: ${all.map((s) => s.name).join(", ")}`.slice(0, 500) });
    return done();
  });
}

export interface OfficerInput {
  id?: string;
  version?: string;
  name: unknown;
  designation: unknown;
  office: unknown;
  phone: unknown;
  phoneWas?: unknown;
}

/** An officer; the phone is sealed and never written to the history ("phone changed" only). */
export async function saveOfficer(by: CurrentUser, input: OfficerInput): Promise<ActionResult> {
  const name = cleanText(input.name, 120);
  if (!name) return refuse("nameMissing", ["name"]);
  const designation = cleanText(input.designation, 120) || null;
  const office = cleanText(input.office, 200) || null;
  if (name.length > 120 || (designation?.length ?? 0) > 120 || (office?.length ?? 0) > 200) return refuse("invalid");
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";
  if (phone && !PHONE_RE.test(phone)) return refuse("badPhone", ["phone"]);
  return prisma.$transaction(async (tx) => {
    if (!input.id) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"officer:" + name.toLowerCase()}))`;
      // The same officer sent twice within a minute (a second tap) is added once.
      const same = await tx.officer.findFirst({ where: { name, designation, office, createdById: by.id, createdAt: { gte: new Date(Date.now() - 60_000) } }, select: { id: true } });
      if (same) return done("officerAdded");
      const o = await tx.officer.create({ data: { name, designation, office, phoneSealed: sealField(phone, FIELD.officerPhone), createdById: by.id, updatedById: by.id }, select: { id: true } });
      await audit(tx, actorOf(by), "app", { action: "officer.create", entityType: "officer", entityId: o.id, summary: `Officer added: ${name}${phone ? ", phone added" : ""}`, after: { name, designation, office } });
      return done("officerAdded");
    }
    const [cur] = await tx.$queryRaw<{ name: string; designation: string | null; office: string | null; version: number }[]>`SELECT "name", "designation", "office", "version" FROM "officers" WHERE "id" = ${input.id}::uuid FOR UPDATE`;
    if (!cur) return refuse("gone");
    if (String(cur.version) !== String(input.version)) return refuse("stale");
    const phoneChanged = phone !== (typeof input.phoneWas === "string" ? input.phoneWas : "");
    const same = cur.name === name && cur.designation === designation && cur.office === office;
    if (same && !phoneChanged) return done("saved");
    await tx.officer.update({
      where: { id: input.id },
      data: { name, designation, office, ...(phoneChanged ? { phoneSealed: sealField(phone, FIELD.officerPhone) } : {}), version: { increment: 1 }, updatedById: by.id },
    });
    await audit(tx, actorOf(by), "app", {
      action: "officer.update",
      entityType: "officer",
      entityId: input.id,
      summary: `Officer changed: ${name}${phoneChanged ? ", phone changed" : ""}`,
      before: { name: cur.name, designation: cur.designation, office: cur.office },
      after: { name, designation, office },
    });
    return done("saved");
  });
}

export async function switchOfficer(by: CurrentUser, id: string, active: boolean): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    const [cur] = await tx.$queryRaw<{ name: string; active: boolean }[]>`SELECT "name", "active" FROM "officers" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!cur) return refuse("gone");
    if (cur.active === active) return done(active ? "switchedOn" : "switchedOff");
    await tx.officer.update({ where: { id }, data: { active, version: { increment: 1 }, updatedById: by.id } });
    await audit(tx, actorOf(by), "app", { action: active ? "officer.on" : "officer.off", entityType: "officer", entityId: id, summary: `Officer ${active ? "switched on" : "switched off"}: ${cur.name}`, before: { active: cur.active }, after: { active } });
    return done(active ? "switchedOn" : "switchedOff");
  });
}
