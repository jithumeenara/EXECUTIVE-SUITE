import "server-only";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { amountOf, cleanText, dayOf, isUnique } from "@/lib/fund-input";
import { earlierProblem, fyOf, periodLabel, periodStarts, rupees, spanOf, termYears, type Earlier, type Span } from "@/lib/fund-sums";
import { todayKey } from "@/lib/time";
import { daysBetween } from "@/lib/work-rules";
import { audit } from "@/server/audit";
import { getMember } from "@/server/member";

// Settings → Funds (REBUILD.md 6.0–6.3, 6.4b): every office login. A fund can be
// switched off, or deleted (removeFund). Amounts are typed by the office, never filled in by the app. Each save posts the
// version it showed: a record somebody else changed meanwhile is refused.

type Json = Record<string, string | number | boolean | null | Record<string, string | null>>;
const money = (p: bigint | number | null) => (p === null ? null : rupees(Number(p)));
const dbDay = (d: string) => new Date(`${d}T00:00:00Z`);

/** For the history. */
const SPAN_WORDS = { 0: "whole term", 1: "each year", 2: "every 2 years", 3: "every 3 years" } as const;

export interface FundInput {
  id?: string;
  version?: string;
  name: unknown;
  /** What one amount covers: "1", "2" or "3" financial years, "0" the whole term. The office chooses. */
  span: unknown;
  /** First financial year of a period → typed amount. */
  years: Record<number, unknown>;
  termLimit: unknown;
  carryForward: boolean;
  overTakesNext: boolean;
  opening: unknown;
  note: unknown;
}

/** Saves a fund; a new one answers with its id. */
export async function saveFund(by: CurrentUser, input: FundInput): Promise<{ r: ActionResult; id?: string }> {
  const member = await getMember();
  if (!member) return { r: refuse("memberFirst") };
  const name = cleanText(input.name, 120);
  if (!name) return { r: refuse("nameMissing", ["name"]) };
  if (name.length > 120) return { r: refuse("invalid", ["name"]) };
  const note = cleanText(input.note, 1000) || null;
  if (note && note.length > 1000) return { r: refuse("invalid", ["note"]) };
  // Never a default: the person says what the amount is for.
  if (typeof input.span !== "string" || !/^[0-3]$/.test(input.span)) return { r: refuse("spanMissing", ["span"]) };
  const spanYears = Number(input.span);
  const term = termYears(member.from, member.to);
  // The 2 or 3 years keep the year they are counted from, also when the term changes.
  const kept = input.id ? await prisma.fund.findUnique({ where: { id: input.id }, select: { span: true, spanFrom: true } }) : null;
  const span: Span = spanOf(spanYears, spanYears < 2 ? null : kept?.span === spanYears && kept.spanFrom !== null ? kept.spanFrom : term[0]);
  // One amount for the whole term: the amounts by year are not on the form and stay as they are.
  const allowed = spanYears === 0 ? [] : periodStarts(span, term);
  const years: { fy: number; amount: number }[] = [];
  for (const fy of allowed) {
    const a = amountOf(input.years[fy]);
    if (a === "bad") return { r: refuse("badAmount", [`y${fy}`]) };
    if (a !== null) years.push({ fy, amount: a });
  }
  const termLimit = amountOf(input.termLimit);
  if (termLimit === "bad") return { r: refuse("badAmount", ["termLimit"]) };
  const opening = amountOf(input.opening);
  if (opening === "bad") return { r: refuse("badAmount", ["opening"]) };
  const thisFy = fyOf(todayKey());

  try {
    return await prisma.$transaction(async (tx) => {
      if (!input.id) {
        const position = await tx.fund.count();
        const f = await tx.fund.create({
          data: {
            name,
            note,
            span: span.years,
            spanFrom: span.from,
            termLimit: termLimit === null ? null : BigInt(termLimit),
            carryForward: input.carryForward,
            overTakesNext: input.overTakesNext,
            openingFy: opening === null ? null : thisFy,
            openingAmount: opening === null ? null : BigInt(opening),
            position,
            createdById: by.id,
            updatedById: by.id,
            years: { create: years.map((y) => ({ fy: y.fy, amount: BigInt(y.amount) })) },
          },
          select: { id: true },
        });
        const after: Json = {
          name,
          span: SPAN_WORDS[span.years],
          years: Object.fromEntries(years.map((y) => [periodLabel(span, y.fy), rupees(y.amount)])),
          termLimit: money(termLimit),
          carryForward: input.carryForward,
          overTakesNext: input.overTakesNext,
          opening: money(opening),
        };
        await audit(tx, actorOf(by), "app", { action: "fund.create", entityType: "fund", entityId: f.id, summary: `Fund added: ${name}`, after });
        return { r: done("fundAdded"), id: f.id };
      }
      const [cur] = await tx.$queryRaw<{ name: string; note: string | null; span: number; spanFrom: number | null; termLimit: bigint | null; carryForward: boolean; overTakesNext: boolean; openingFy: number | null; openingAmount: bigint | null; version: number }[]>`
        SELECT "name", "note", "span", "spanFrom", "termLimit", "carryForward", "overTakesNext", "openingFy", "openingAmount", "version" FROM "funds" WHERE "id" = ${input.id}::uuid AND "removedAt" IS NULL FOR UPDATE`;
      if (!cur) return { r: refuse("gone") };
      if (String(cur.version) !== String(input.version)) return { r: refuse("stale") };
      const oldYears = await tx.fundYear.findMany({ where: { fundId: input.id }, select: { fy: true, amount: true } });
      const before: Json = {};
      const after: Json = {};
      const change = (k: string, a: string | boolean | null, b: string | boolean | null) => {
        if (a !== b) {
          before[k] = a;
          after[k] = b;
        }
      };
      change("name", cur.name, name);
      if (cur.note !== note) change("note", cur.note ? "given" : null, note ? "changed" : null);
      const oldSpan = spanOf(cur.span, cur.spanFrom);
      const spanChanged = oldSpan.years !== span.years;
      change("span", SPAN_WORDS[oldSpan.years], SPAN_WORDS[span.years]);
      change("termLimit", money(cur.termLimit), money(termLimit));
      change("carryForward", cur.carryForward, input.carryForward);
      change("overTakesNext", cur.overTakesNext, input.overTakesNext);
      change("opening", money(cur.openingAmount), money(opening));
      // Only the periods of the term are on the form; an amount outside it is left as it is.
      const gone = spanChanged && spanYears !== 0 ? oldYears.filter((y) => term.includes(y.fy) || allowed.includes(y.fy)).map((y) => y.fy) : allowed;
      if (spanChanged && spanYears !== 0) {
        // Amounts for another length of time mean something else: the new ones take their place, the
        // history keeps the old ones.
        for (const y of oldYears.filter((o) => gone.includes(o.fy))) before[`${SPAN_WORDS[oldSpan.years]} ${periodLabel(oldSpan.years === 0 ? spanOf(1, null) : oldSpan, y.fy)}`] = money(y.amount);
        for (const y of years) after[`${SPAN_WORDS[span.years]} ${periodLabel(span, y.fy)}`] = rupees(y.amount);
      } else
        for (const fy of allowed) {
          const was = oldYears.find((y) => y.fy === fy);
          const now = years.find((y) => y.fy === fy);
          change(periodLabel(span, fy), was ? money(was.amount) : null, now ? rupees(now.amount) : null);
        }
      if (Object.keys(after).length === 0 && cur.note === note) return { r: done("saved") };
      await tx.fundYear.deleteMany({ where: { fundId: input.id, fy: { in: gone }, NOT: { fy: { in: years.map((y) => y.fy) } } } });
      for (const y of years) {
        await tx.fundYear.upsert({ where: { fundId_fy: { fundId: input.id, fy: y.fy } }, create: { fundId: input.id, fy: y.fy, amount: BigInt(y.amount) }, update: { amount: BigInt(y.amount) } });
      }
      await tx.fund.update({
        where: { id: input.id },
        data: {
          name,
          note,
          span: span.years,
          spanFrom: span.from,
          termLimit: termLimit === null ? null : BigInt(termLimit),
          carryForward: input.carryForward,
          overTakesNext: input.overTakesNext,
          // The year the opening balance is brought into is kept from when it was typed for this length.
          openingFy: opening === null ? null : spanChanged ? thisFy : (cur.openingFy ?? thisFy),
          openingAmount: opening === null ? null : BigInt(opening),
          version: { increment: 1 },
          updatedById: by.id,
        },
      });
      await audit(tx, actorOf(by), "app", { action: "fund.update", entityType: "fund", entityId: input.id, summary: `Fund changed: ${name}`, before, after });
      return { r: done("saved") };
    });
  } catch (err) {
    if (isUnique(err)) return { r: refuse("fundNameTaken", ["name"]) };
    throw err;
  }
}

export async function switchFund(by: CurrentUser, id: string, active: boolean): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    const [cur] = await tx.$queryRaw<{ name: string; active: boolean }[]>`SELECT "name", "active" FROM "funds" WHERE "id" = ${id}::uuid AND "removedAt" IS NULL FOR UPDATE`;
    if (!cur) return refuse("gone");
    if (cur.active === active) return done(active ? "switchedOn" : "switchedOff");
    await tx.fund.update({ where: { id }, data: { active, version: { increment: 1 }, updatedById: by.id } });
    await audit(tx, actorOf(by), "app", { action: active ? "fund.on" : "fund.off", entityType: "fund", entityId: id, summary: `Fund ${active ? "switched on" : "switched off"}: ${cur.name}`, before: { active: cur.active }, after: { active } });
    return done(active ? "switchedOn" : "switchedOff");
  });
}

/** What still speaks of a fund: its works (those taken off too), and money typed as spent before the app. */
export async function fundUses(id: string, db: Prisma.TransactionClient = prisma): Promise<{ works: number; money: boolean }> {
  const [works, whole, parts] = await Promise.all([
    db.work.count({ where: { category: { fundId: id } } }),
    db.fundEarlier.count({ where: { fundId: id, OR: [{ totalAll: { gt: 0 } }, { unknownAll: { gt: 0 } }] } }),
    db.fundEarlierCategory.count({ where: { category: { fundId: id }, all: { gt: 0 } } }),
  ]);
  return { works, money: whole + parts > 0 };
}

/** Deletes a fund (DECISIONS 129). Never used: gone with its categories. Used: off every list for good, its works and figures stay. */
export async function removeFund(by: CurrentUser, id: string, version: unknown): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    const [cur] = await tx.$queryRaw<{ name: string; version: number }[]>`SELECT "name", "version" FROM "funds" WHERE "id" = ${id}::uuid AND "removedAt" IS NULL FOR UPDATE`;
    if (!cur) return done("deleted");
    if (String(cur.version) !== String(version)) return refuse("stale");
    // A work being added holds its category: it is waited for, and then counted.
    await tx.$queryRaw`SELECT "id" FROM "fund_categories" WHERE "fundId" = ${id}::uuid ORDER BY "id" FOR UPDATE`;
    const uses = await fundUses(id, tx);
    const used = uses.works > 0 || uses.money;
    if (used) await tx.fund.update({ where: { id }, data: { active: false, removedAt: new Date(), version: { increment: 1 }, updatedById: by.id } });
    else {
      await tx.fundEarlierCategory.deleteMany({ where: { category: { fundId: id } } });
      await tx.fundCategory.deleteMany({ where: { fundId: id } });
      await tx.fund.delete({ where: { id } });
    }
    await audit(tx, actorOf(by), "app", { action: "fund.remove", entityType: "fund", entityId: id, summary: `Fund deleted: ${cur.name}${used ? `, its ${uses.works} works stay` : ""}`, before: { name: cur.name } });
    return done("deleted");
  });
}

export interface EarlierInput {
  /** What one amount covered on the page that was shown. */
  span: unknown;
  fundId: string;
  version: string;
  mode: unknown;
  totalAll: unknown;
  totalThisYear: unknown;
  unknownAll: unknown;
  unknownThisYear: unknown;
  /** Category id → typed figures. */
  categories: Record<string, { all: unknown; thisYear: unknown; withinDates: unknown }>;
}

/**
 * Money spent before the app (REBUILD.md 6.3). Both ways are kept; the mode chooses which counts.
 * A part can never be more than its total. The "this year" figures belong to the financial year
 * of the day they are saved (the form names that year), so a new year stops counting them.
 */
export async function saveEarlier(by: CurrentUser, input: EarlierInput): Promise<ActionResult> {
  const mode = input.mode;
  if (mode !== "none" && mode !== "total" && mode !== "byCategory") return refuse("invalid", ["mode"]);
  const nums: Record<string, number> = {};
  for (const [k, v] of [
    ["totalAll", input.totalAll],
    ["totalThisYear", input.totalThisYear],
    ["unknownAll", input.unknownAll],
    ["unknownThisYear", input.unknownThisYear],
  ] as const) {
    const a = amountOf(v);
    if (a === "bad") return refuse("badAmount", [k]);
    nums[k] = a ?? 0;
  }
  const fy = fyOf(todayKey());
  return prisma.$transaction(async (tx) => {
    const [fund] = await tx.$queryRaw<{ name: string; span: number }[]>`SELECT "name", "span" FROM "funds" WHERE "id" = ${input.fundId}::uuid AND "removedAt" IS NULL FOR UPDATE`;
    if (!fund) return refuse("gone");
    // "This period" meant another length of time when the page was opened.
    if (String(fund.span) !== String(input.span)) return refuse("stale");
    // With one amount for the whole term the part "of this year" is not on the form and counts for
    // nothing: it is kept, but never more than its total.
    const part = (all: number, thisYear: number) => (fund.span === 0 ? Math.min(all, thisYear) : thisYear);
    nums.totalThisYear = part(nums.totalAll, nums.totalThisYear);
    nums.unknownThisYear = part(nums.unknownAll, nums.unknownThisYear);
    const cur = await tx.fundEarlier.findUnique({ where: { fundId: input.fundId } });
    if (String(cur?.version ?? 0) !== String(input.version)) return refuse("stale");
    const cats = await tx.fundCategory.findMany({ where: { fundId: input.fundId }, select: { id: true, name: true, period: true } });
    const byCategory: Record<string, { all: number; thisYear: number; withinDates?: number }> = {};
    for (const c of cats) {
      const typed = input.categories[c.id];
      if (!typed) continue;
      const all = amountOf(typed.all);
      const thisYear = amountOf(typed.thisYear);
      const within = c.period === "dates" ? amountOf(typed.withinDates) : null;
      if (all === "bad") return refuse("badAmount", [`c-all-${c.id}`]);
      if (thisYear === "bad") return refuse("badAmount", [`c-year-${c.id}`]);
      if (within === "bad") return refuse("badAmount", [`c-within-${c.id}`]);
      byCategory[c.id] = { all: all ?? 0, thisYear: part(all ?? 0, thisYear ?? 0), ...(within !== null ? { withinDates: within } : {}) };
    }
    const unknown = { all: nums.unknownAll, thisYear: nums.unknownThisYear };
    // Both ways are checked, because both are kept.
    const checks: Earlier[] = [
      { mode: "total", all: nums.totalAll, thisYear: nums.totalThisYear, fy },
      { mode: "byCategory", fy, byCategory, unknown },
    ];
    for (const e of checks) {
      const problem = earlierProblem(e);
      if (problem === "partOverTotal") return refuse("partOverTotal");
      if (problem) return refuse("badAmount");
    }
    const data = {
      mode,
      // Not asked with one amount for the whole term: the part keeps the year it was typed for.
      fy: mode === "none" ? (cur?.fy ?? null) : fund.span === 0 ? (cur?.fy ?? fy) : fy,
      totalAll: BigInt(nums.totalAll),
      totalThisYear: BigInt(nums.totalThisYear),
      unknownAll: BigInt(nums.unknownAll),
      unknownThisYear: BigInt(nums.unknownThisYear),
      updatedById: by.id,
    };
    await tx.fundEarlier.upsert({ where: { fundId: input.fundId }, create: { fundId: input.fundId, ...data, version: 1 }, update: { ...data, version: { increment: 1 } } });
    for (const c of cats) {
      const v = byCategory[c.id];
      if (!v) continue;
      const row = { all: BigInt(v.all), thisYear: BigInt(v.thisYear), withinDates: v.withinDates === undefined ? null : BigInt(v.withinDates) };
      await tx.fundEarlierCategory.upsert({ where: { categoryId: c.id }, create: { categoryId: c.id, ...row }, update: row });
    }
    await audit(tx, actorOf(by), "app", {
      action: "fund.earlier",
      entityType: "fund",
      entityId: input.fundId,
      summary: `Money spent before the app changed: ${fund.name}`,
      before: cur ? { mode: cur.mode, fy: cur.fy, total: money(cur.totalAll), thisYear: money(cur.totalThisYear) } : undefined,
      after: {
        mode,
        fy: data.fy,
        total: rupees(nums.totalAll),
        thisYear: rupees(nums.totalThisYear),
        byCategory: Object.fromEntries(cats.filter((c) => byCategory[c.id]).map((c) => [c.name, `${rupees(byCategory[c.id].all)} / ${rupees(byCategory[c.id].thisYear)}`])),
        unknown: `${rupees(unknown.all)} / ${rupees(unknown.thisYear)}`,
      },
    });
    return done("saved");
  });
}

// ---------------------------------------------------------------------------------------------
// Categories (REBUILD.md 6.2): custom, optional amount with its own period. One in use cannot be
// removed (it can be renamed).

export interface CategoryInput {
  id?: string;
  fundId: string;
  version?: string;
  name: unknown;
  amount: unknown;
  period: unknown;
  from: unknown;
  to: unknown;
}

export async function saveCategory(by: CurrentUser, input: CategoryInput): Promise<ActionResult> {
  const name = cleanText(input.name, 120);
  if (!name) return refuse("nameMissing", ["name"]);
  if (name.length > 120) return refuse("invalid", ["name"]);
  const amount = amountOf(input.amount);
  if (amount === "bad") return refuse("badAmount", ["amount"]);
  const period = input.period;
  if (period !== "year" && period !== "term" && period !== "dates") return refuse("invalid", ["period"]);
  let from: string | null = null;
  let to: string | null = null;
  if (period === "dates") {
    from = dayOf(input.from);
    to = dayOf(input.to);
    if (!from || !to || to < from) return refuse("periodDates", ["from", "to"]);
  }
  try {
    return await prisma.$transaction(async (tx) => {
      const [fund] = await tx.$queryRaw<{ name: string }[]>`SELECT "name" FROM "funds" WHERE "id" = ${input.fundId}::uuid AND "removedAt" IS NULL FOR UPDATE`;
      if (!fund) return refuse("gone");
      const now = { name, amount: money(amount), period, from, to };
      if (!input.id) {
        const position = await tx.fundCategory.count({ where: { fundId: input.fundId } });
        const c = await tx.fundCategory.create({
          data: { fundId: input.fundId, name, amount: amount === null ? null : BigInt(amount), period, periodFrom: from ? dbDay(from) : null, periodTo: to ? dbDay(to) : null, position, createdById: by.id, updatedById: by.id },
          select: { id: true },
        });
        await audit(tx, actorOf(by), "app", { action: "category.create", entityType: "fund_category", entityId: c.id, summary: `Category added to ${fund.name}: ${name}`, after: now });
        return done("categoryAdded");
      }
      const [cur] = await tx.$queryRaw<{ fundId: string; name: string; amount: bigint | null; period: string; periodFrom: Date | null; periodTo: Date | null; version: number }[]>`
        SELECT "fundId", "name", "amount", "period", "periodFrom", "periodTo", "version" FROM "fund_categories" WHERE "id" = ${input.id}::uuid FOR UPDATE`;
      if (!cur || cur.fundId !== input.fundId) return refuse("gone");
      if (String(cur.version) !== String(input.version)) return refuse("stale");
      const was = { name: cur.name, amount: money(cur.amount), period: cur.period, from: cur.periodFrom?.toISOString().slice(0, 10) ?? null, to: cur.periodTo?.toISOString().slice(0, 10) ?? null };
      if (JSON.stringify(was) === JSON.stringify(now)) return done("saved");
      await tx.fundCategory.update({
        where: { id: input.id },
        data: { name, amount: amount === null ? null : BigInt(amount), period, periodFrom: from ? dbDay(from) : null, periodTo: to ? dbDay(to) : null, version: { increment: 1 }, updatedById: by.id },
      });
      await audit(tx, actorOf(by), "app", { action: "category.update", entityType: "fund_category", entityId: input.id, summary: `Category changed in ${fund.name}: ${name}`, before: was, after: now });
      return done("saved");
    });
  } catch (err) {
    if (isUnique(err)) return refuse("categoryNameTaken", ["name"]);
    throw err;
  }
}

/** Removes a category no work uses and no earlier spending names. */
export async function removeCategory(by: CurrentUser, id: string): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    const [cur] = await tx.$queryRaw<{ fundId: string; name: string }[]>`SELECT "fundId", "name" FROM "fund_categories" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!cur) return refuse("gone");
    // Taken-off works keep their category too, so they count.
    const works = await tx.work.count({ where: { categoryId: id } });
    const early = await tx.fundEarlierCategory.findUnique({ where: { categoryId: id }, select: { all: true } });
    if (works > 0 || (early && early.all > BigInt(0))) return refuse("categoryInUse");
    await tx.fundEarlierCategory.deleteMany({ where: { categoryId: id } });
    await tx.fundCategory.delete({ where: { id } });
    await audit(tx, actorOf(by), "app", { action: "category.remove", entityType: "fund_category", entityId: id, summary: `Category removed: ${cur.name}`, before: { name: cur.name } });
    return done("deleted");
  });
}

/** Moves a category one place up or down in its fund. */
/** `swapWith` is the neighbour the page showed ("" at the end): a repeated tap is refused. */
export async function moveCategory(by: CurrentUser, id: string, dir: "up" | "down", swapWith: string): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    const [cur] = await tx.$queryRaw<{ fundId: string }[]>`SELECT "fundId" FROM "fund_categories" WHERE "id" = ${id}::uuid`;
    if (!cur) return refuse("gone");
    await tx.$queryRaw`SELECT "id" FROM "funds" WHERE "id" = ${cur.fundId}::uuid FOR UPDATE`;
    const all = await tx.fundCategory.findMany({ where: { fundId: cur.fundId }, orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true } });
    const i = all.findIndex((c) => c.id === id);
    const j = dir === "up" ? i - 1 : i + 1;
    if (i < 0) return refuse("gone");
    if ((all[j]?.id ?? "") !== swapWith) return refuse("stale");
    if (j < 0 || j >= all.length) return done();
    [all[i], all[j]] = [all[j], all[i]];
    for (const [k, c] of all.entries()) await tx.fundCategory.update({ where: { id: c.id }, data: { position: k } });
    await audit(tx, actorOf(by), "app", { action: "category.order", entityType: "fund_category", entityId: id, summary: `Categories reordered: ${all.map((c) => c.name).join(", ")}`.slice(0, 500) });
    return done();
  });
}

// ---------------------------------------------------------------------------------------------
// Election period (REBUILD.md 6.4b). The office decides what is allowed; the app only stops
// counting days.

export async function addElection(by: CurrentUser, fromText: unknown, toText: unknown): Promise<ActionResult> {
  const from = dayOf(fromText);
  const to = dayOf(toText);
  if (!from || !to || to < from) return refuse("periodDates", ["from", "to"]);
  // An election period lasts weeks, never more than a year: a longer one is a typing slip.
  if (daysBetween(from, to) > 366) return refuse("periodLong", ["from", "to"]);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('election-periods'))`;
    // The same period twice (a second tap) is counted once.
    const same = await tx.electionPeriod.findFirst({ where: { fromDay: dbDay(from), toDay: dbDay(to) }, select: { id: true } });
    if (same) return done("electionAdded");
    const e = await tx.electionPeriod.create({ data: { fromDay: dbDay(from), toDay: dbDay(to), createdById: by.id, updatedById: by.id }, select: { id: true } });
    await audit(tx, actorOf(by), "app", { action: "election.create", entityType: "election_period", entityId: e.id, summary: `Election period added: ${from} – ${to}`, after: { from, to } });
    return done("electionAdded");
  });
}

export async function removeElection(by: CurrentUser, id: string): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    const [cur] = await tx.$queryRaw<{ fromDay: Date; toDay: Date }[]>`SELECT "fromDay", "toDay" FROM "election_periods" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!cur) return done("electionRemoved");
    await tx.electionPeriod.delete({ where: { id } });
    const from = cur.fromDay.toISOString().slice(0, 10);
    const to = cur.toDay.toISOString().slice(0, 10);
    await audit(tx, actorOf(by), "app", { action: "election.remove", entityType: "election_period", entityId: id, summary: `Election period removed: ${from} – ${to}`, before: { from, to } });
    return done("electionRemoved");
  });
}
