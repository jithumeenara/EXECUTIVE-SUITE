import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import type { Dictionary } from "@/i18n/dictionaries/en";
import type { Locale } from "@/i18n/locale";
import { prisma } from "@/lib/db";
import { honorWord, mlCase, nameWithHonor, type Honorific } from "@/lib/honorific";
import { isSolemn, mascotView, type MascotFacts, type MascotSaid, type MascotView, type MascotWho } from "@/lib/mascot";
import type { FullLine } from "@/lib/mascot-voice";
import { cardsOfDay, type ProgrammeCard } from "@/server/programmes";
import { tripView } from "@/server/trips";
import { addDaysKey, istDateKey } from "@/lib/time";
import { spokenWords } from "@/lib/speech";
import type { Prisma } from "@/generated/prisma/client";
import { getSetting } from "@/server/system-settings";

// The mascot says names, titles and times too (owner, 31 Dec 2026). They cannot be recorded beforehand, and this server
// is too small for the voice model: it writes down which lines are wanted, a computer of the office fetches them, makes
// them with the same voice and sends them back. Until then the general recording is used. No other company hears a word.

/** SHA-256 of the maker's key; the key itself is shown once and kept nowhere here. */
export const MAKER_KEY = "voice.makerKey";
const BEAT = "voice-maker";
const DAY = 86_400_000;
/** Taken and not sent back for so long: somebody else may take it. */
const CLAIM_MS = 10 * 60_000;
const TRIES = 3;
/** Never more than this waiting: a flood of titles does not fill the table. */
const WAITING = 400;
const KEEP_MS = 14 * DAY;

export const hashOf = (s: string) => createHash("sha256").update(s).digest("hex");
export const newMakerKey = () => `esv_${randomBytes(32).toString("base64url")}`;

/** A programme became private, got another name or is gone: every line with its title goes too, made or not. */
export async function dropLinesOf(tx: Prisma.TransactionClient, title: string, places: string[] = []): Promise<void> {
  // A long title is cut in the line, and the last letters may be another word there.
  const said = [...new Set((["en", "ml"] as const).flatMap((l) => [spokenWords(title.slice(0, 90), l).replace(/\S*$/, (last) => (title.length > 90 ? "" : last)).trim(), ...places.map((p) => spokenWords(p, l).trim())]))].filter(Boolean);
  for (const s of said) await tx.$executeRaw`DELETE FROM "voice_lines" WHERE position(lower(${s}) IN lower("text")) > 0`;
}

/** Every minute, also with no maker there: what nobody asked for goes, and what failed gets another chance the next day. */
export async function tidyLines(now: Date): Promise<number> {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const { count } = await prisma.voiceLine.deleteMany({ where: { OR: [{ askedAt: { lt: ago(KEEP_MS) } }, { madeAt: null, askedAt: { lt: ago(1.5 * DAY) } }] } });
  await prisma.voiceLine.updateMany({ where: { madeAt: null, tries: { gte: TRIES }, claimedAt: { lt: ago(DAY) } }, data: { tries: 0 } });
  // One made private while its lines were being written: they go within the minute.
  const closed = await prisma.programme.findMany({ where: { kind: "private", updatedAt: { gt: ago(3 * 60_000) } }, select: { title: true }, take: 50 });
  if (closed.length) await prisma.$transaction(async (tx) => { for (const p of closed) await dropLinesOf(tx, p.title); });
  return count;
}

const keyOf = (locale: Locale, l: FullLine) => hashOf(`${locale}:${l.feel}:${l.text}`);

/** Does this request hold the maker's key? */
export async function isMaker(header: string | null): Promise<boolean> {
  const sent = /^Bearer (esv_[A-Za-z0-9_-]{43})$/.exec(header ?? "")?.[1];
  const saved = await getSetting(MAKER_KEY);
  if (!sent || !saved || saved.length !== 64) return false;
  return timingSafeEqual(Buffer.from(hashOf(sent), "hex"), Buffer.from(saved, "hex"));
}

interface Wanted extends FullLine {
  locale: Locale;
  needAt: Date;
}
async function want(lines: Wanted[], now: Date): Promise<void> {
  const by = new Map(lines.map((l) => [keyOf(l.locale, l), l]));
  if (!by.size) return;
  const has = await prisma.voiceLine.findMany({ where: { key: { in: [...by.keys()] } }, select: { key: true } });
  await prisma.voiceLine.updateMany({ where: { key: { in: has.map((h) => h.key) }, askedAt: { lt: new Date(now.getTime() - DAY / 4) } }, data: { askedAt: now } });
  for (const h of has) by.delete(h.key);
  const room = by.size ? WAITING - (await prisma.voiceLine.count({ where: { madeAt: null, tries: { lt: TRIES } } })) : 0;
  if (room > 0) await prisma.voiceLine.createMany({ data: [...by].slice(0, room).map(([key, l]) => ({ key, locale: l.locale, feel: l.feel, text: l.text, needAt: l.needAt, askedAt: now })), skipDuplicates: true });
}

/** The view as the browser gets it: with the recordings in full where they are there; the missing ones are asked for. */
export async function withFullVoice({ full, ...view }: MascotSaid, locale: Locale, now: Date, mayAsk: boolean): Promise<MascotView> {
  // Nothing that is not said aloud is written down either: a private programme, a funeral.
  const lines = view.aloud ? full : [];
  if (!lines.some(Boolean) || !(await getSetting(MAKER_KEY))) return view;
  const keys = lines.map((l) => (l ? keyOf(locale, l) : ""));
  const made = await prisma.voiceLine.findMany({ where: { key: { in: keys.filter(Boolean) }, madeAt: { not: null } }, select: { id: true, key: true } });
  if (mayAsk) after(() => want(lines.flatMap((l) => (l ? [{ ...l, locale, needAt: now }] : [])), now).catch((err) => console.error("Voice lines:", err instanceof Error ? err.name : "error")));
  return { ...view, clips: view.clips.map((c, i) => { const m = made.find((x) => x.key === keys[i]); return m ? `/api/voice/${m.id}` : c; }) };
}

const NOTHING: Omit<MascotFacts, "now"> = { total: 1, after: 0, next: null, on: false, arrived: false, going: false, pause: null, there: null, late: 0, km: null, leave: null, leg: null, grief: false, tomorrow: null };

/** What will be said of a programme before, late, on the way and the evening before, for the member and for the others. */
export function linesAhead(p: { title: string; kind: string; due: Date; start: string }, leave: Date | null, who: MascotWho, t: Dictionary): FullLine[] {
  const next = { title: p.title, kind: p.kind, hidden: false, due: p.due, end: new Date(p.due.getTime() + 3_600_000) };
  const on = (d: Date, min: number) => new Date(d.getTime() + min * 60_000);
  const states: MascotFacts[] = [
    { ...NOTHING, now: on(leave ?? p.due, -30), next, leave },
    { ...NOTHING, now: on(leave ?? p.due, -30), next, leave: null, arrived: true },
    ...(leave ? [{ ...NOTHING, now: on(leave, 1), next, leave }] : []),
    { ...NOTHING, now: on(p.due, -10), next, going: true },
    { ...NOTHING, now: on(p.due, -10), next, going: true, pause: { until: p.due, name: "-" } },
    { ...NOTHING, now: on(p.due, -720), tomorrow: { start: p.start, hidden: false, kind: p.kind, title: p.title } },
  ];
  const out = new Map<string, FullLine>();
  for (const f of states) {
    const v = mascotView(f, who, t);
    if (!v.aloud) continue;
    // Greetings by name and the name of a break are asked for when they come up: nobody is named here.
    v.lines.forEach((l, i) => {
      const x = v.full[i];
      if (x && v.acts[i] !== "wave" && !/^-|, ?[.!?]/.test(l)) out.set(x.text, x);
    });
  }
  return [...out.values()];
}

/** The programmes of today and tomorrow, before somebody opens the page. */
async function wantAhead(now: Date): Promise<void> {
  const today = istDateKey(now);
  const [member, readers, ...days] = await Promise.all([
    prisma.member.findUnique({ where: { id: 1 }, select: { name: true, honorific: true } }),
    prisma.user.findMany({ where: { mascot: true, mascotAllowed: true, active: true, deletedAt: null }, select: { locale: true, alertLabel: true }, distinct: ["locale", "alertLabel"] }),
    // Without a reader every private one is covered.
    cardsOfDay(today, now),
    cardsOfDay(addDaysKey(today, 1), now),
  ]);
  if (!member) return;
  const open = (p: ProgrammeCard) => !p.hidden && p.kind !== "private" && p.stored === "planned" && p.due > now && !isSolemn(p.title);
  const h = member.honorific as Honorific;
  for (const p of days.flat().filter(open).slice(0, 20)) {
    const leave = (await tripView(p.id, now))?.leaveBy ?? null;
    const lines: Wanted[] = [];
    for (const locale of ["ml", "en"] as const) {
      const t = (locale === "ml" ? ml : en) as unknown as Dictionary;
      const one = honorWord(h, locale);
      for (const role of ["member", "office"] as const) {
        if (!readers.some((r) => r.locale === locale && (r.alertLabel === "executive") === (role === "member"))) continue;
        const who: MascotWho = { locale, trip: role, leg: role, to: role === "member" ? one : "", sir: nameWithHonor(member.name, h, locale), one, whom: locale === "ml" ? mlCase(one, "to") : one, forOne: locale === "ml" ? mlCase(one, "for") : one, drives: false };
        for (const l of linesAhead({ title: p.title, kind: p.kind, due: p.due, start: p.reach ?? p.start }, leave, who, t)) lines.push({ ...l, locale, needAt: new Date(Math.max(now.getTime(), (leave ?? p.due).getTime() - DAY / 8)) });
      }
    }
    // It may have been closed or deleted since the day was read.
    if (await prisma.programme.count({ where: { id: p.id, title: p.title, kind: { not: "private" } } })) await want(lines, now);
  }
}

const AHEAD_MS = 5 * 60_000;
let ahead = 0;
/** The next line to make, taken for this maker; null: nothing to do. */
export async function takeLine(now: Date): Promise<{ id: string; locale: string; feel: string; text: string; tries: number } | null> {
  const beat = { startedAt: now, beatAt: now, detail: "" };
  await prisma.workerHeartbeat.upsert({ where: { name: BEAT }, create: { name: BEAT, ...beat }, update: { beatAt: now } });
  if (now.getTime() - ahead > AHEAD_MS) {
    ahead = now.getTime();
    await wantAhead(now);
  }
  const stale = new Date(now.getTime() - CLAIM_MS);
  const [row] = await prisma.$queryRaw<{ id: string; locale: string; feel: string; text: string; tries: number }[]>`
    UPDATE "voice_lines" SET "claimedAt" = ${now}, "tries" = "tries" + 1
    WHERE "id" = (SELECT "id" FROM "voice_lines" WHERE "madeAt" IS NULL AND "tries" < ${TRIES} AND ("claimedAt" IS NULL OR "claimedAt" < ${stale}) ORDER BY "needAt", "id" LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING "id", "locale", "feel", "text", "tries"`;
  return row ?? null;
}

export const LARGEST = 600_000;
/** An MP3 by its first bytes: a tag, or a frame of layer III. */
export const isMp3 = (b: Uint8Array) => b.length >= 500 && b.length <= LARGEST && ((b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && ((b[1] ?? 0) & 0xe6) === 0xe2));

/** Puts the recording to its line; the first one counts. False: no such line is waiting. */
export async function keepLine(id: string, audio: Uint8Array<ArrayBuffer>, now: Date): Promise<boolean> {
  const { count } = await prisma.voiceLine.updateMany({ where: { id, madeAt: null, claimedAt: { not: null } }, data: { audio, madeAt: now } });
  return count === 1;
}

/** For System configuration: is a maker there, and what waits. */
export async function makerState(now: Date): Promise<{ on: boolean; seenAt: Date | null; running: boolean; waiting: number; made: number }> {
  const [beat, waiting, made] = await Promise.all([
    prisma.workerHeartbeat.findUnique({ where: { name: BEAT } }),
    prisma.voiceLine.count({ where: { madeAt: null, tries: { lt: TRIES } } }),
    prisma.voiceLine.count({ where: { madeAt: { not: null } } }),
  ]);
  return { on: !!(await getSetting(MAKER_KEY)), seenAt: beat?.beatAt ?? null, running: !!beat && now.getTime() - beat.beatAt.getTime() < 3 * 60_000, waiting, made };
}
