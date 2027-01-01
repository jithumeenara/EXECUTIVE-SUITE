"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { done, refuse, type ActionResult, type ActionState, type Say } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { sealSecret } from "@/lib/secret-box";
import { audit } from "@/server/audit";
import { guarded } from "@/server/guarded";
import { telegramCall, TelegramError } from "@/server/telegram/api";
import { BOT_NAME } from "@/server/telegram/settings";
import { claimMapsCall, mapsKey, mapsSwitchedOff } from "@/server/google-maps";
import { allowLookup, GoogleError, googleCall, guardedHttp } from "@/server/maps-link";
import { routeRequest } from "@/lib/road-route";
import type { KeyState } from "@/lib/map-problem";
import { wakeRoads } from "@/server/road-routes";
import { workerStatus } from "@/server/worker-status";
import { getSecret } from "@/server/system-settings";
import { hashOf, MAKER_KEY, newMakerKey } from "@/server/voice-lines";

// System configuration, Google part (Global Admin only, checked here). The key is sealed with
// SETTINGS_ENCRYPTION_KEY and never written to the audit log, a log or the browser. Every form
// posts the time of the value it showed: a change made meanwhile is refused.

/** The server's key, and the one of the map page. */
const KEYS = { server: "maps.apiKey", browser: "maps.browserKey" } as const;
const ON = "maps.enabled";
const LIMIT = "maps.dailyLimit";
const CHECK_MS = 8000;
/** Google API keys: "AIza" and 35 more, but any key of letters, digits, - and _ is taken. */
const GOOGLE_KEY = /^[A-Za-z0-9_-]{30,80}$/;

const shown = async (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], key: string) => {
  // A row that is not there yet cannot be locked: two first saves wait for each other here.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"system:" + key}))`;
  const [row] = await tx.$queryRaw<{ updatedAt: Date }[]>`SELECT "updatedAt" FROM "system_settings" WHERE "key" = ${key} FOR UPDATE`;
  return row ? row.updatedAt.toISOString() : "none";
};

const KeyInput = z.object({ which: z.enum(["server", "browser"]), key: z.string().max(200).optional(), remove: z.enum(["1"]).optional(), was: z.string().max(40) });

/** Saves (or with remove=1 takes away) a Google key: the server's (Places and Routes) or the map page's. */
export async function saveGoogleKey(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize("system");
    const p = KeyInput.safeParse(Object.fromEntries(form));
    if (!p.success) return refuse("invalid");
    const { which } = p.data;
    const KEY = KEYS[which];
    const remove = p.data.remove === "1";
    const value = (p.data.key ?? "").trim();
    if (!remove && !GOOGLE_KEY.test(value)) return refuse("keyWrong", ["key"]);
    return prisma.$transaction(async (tx) => {
      const was = await shown(tx, KEY);
      if (was !== p.data.was) return refuse("stale");
      const had = (await tx.systemSetting.findUnique({ where: { key: KEY }, select: { secret: true } }))?.secret ?? false;
      if (remove) {
        // Emptied, not deleted: getSecret reads a row that is not secret as "no key".
        if (!had) return done("keyRemoved");
        await tx.systemSetting.update({ where: { key: KEY }, data: { value: "", secret: false, updatedById: user.id } });
      } else {
        // The map key goes to browsers: it must never be the server's key.
        const other = await getSecret(KEYS[which === "server" ? "browser" : "server"]).catch(() => null);
        if (other === value || (which === "browser" && process.env.GOOGLE_MAPS_API_KEY?.trim() === value)) return refuse("keySame", ["key"]);
        const sealed = sealSecret(value, KEY);
        await tx.systemSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: sealed, secret: true, updatedById: user.id }, update: { value: sealed, secret: true, updatedById: user.id } });
      }
      await audit(tx, actorOf(user), "app", {
        action: `system.${which === "server" ? "mapsKey" : "mapKey"}.${remove ? "remove" : "save"}`,
        entityType: "setting",
        entityId: KEY,
        summary: `Google ${which} key ${remove ? "removed" : "saved"}`,
        before: { set: had },
        after: { set: !remove },
      });
      return done(remove ? "keyRemoved" : "keySaved");
    });
  });
  if (result.ok) {
    wakeRoads();
    revalidatePath("/settings", "layout");
  }
  return result;
}

export type KeysAnswer = { ok: true; places: KeyState; roads: KeyState } | { ok: false; say: Say };

/** Does the server's key work? One small question each to Places and Routes, counted like any other. The key and Google's own words never leave the server. */
export async function checkGoogleKeys(): Promise<KeysAnswer> {
  let found: { places: KeyState; roads: KeyState } | null = null;
  const result = await guarded(async () => {
    const user = await authorize("system");
    if (!allowLookup(`keys:${user.id}`, Date.now(), 5)) return refuse("tooManySends");
    const key = await mapsKey();
    if (!key) {
      const state: KeyState = (await mapsSwitchedOff()) ? "off" : "none";
      found = { places: state, roads: state };
      return done();
    }
    const ask = async (call: "details" | "route", question: () => Promise<unknown>): Promise<KeyState> => {
      if (!(await claimMapsCall(call)).ok) return "limit";
      try {
        const answer = await question();
        // No road at all is no proof that the key works; a place that is gone is.
        return call === "route" && answer === null ? "other" : "ok";
      } catch (err) {
        return err instanceof GoogleError ? err.why : "net";
      }
    };
    const [places, roads] = await Promise.all([
      // Any place answers it (a place Google no longer has counts too): only the ID is asked for.
      ask("details", () => googleCall(guardedHttp, key, { api: "Places API (New)", method: "GET", path: "/v1/places/ChIJN1t_tDeuEmsRUsoyG83frY4", fields: "id", timeoutMs: CHECK_MS })),
      ask("route", () => googleCall(guardedHttp, key, { api: "Routes API", method: "POST", path: "/directions/v2:computeRoutes", fields: "routes.distanceMeters", timeoutMs: CHECK_MS, body: routeRequest({ latitude: 8.5241, longitude: 76.9366 }, { latitude: 8.8932, longitude: 76.6141 }) })),
    ]);
    // It works again: the pages may ask at once.
    if (roads === "ok") wakeRoads();
    found = { places, roads };
    return done();
  });
  if (!result.ok) return { ok: false, say: result.say };
  return found ? { ok: true, ...(found as { places: KeyState; roads: KeyState }) } : { ok: false, say: "failed" };
}

const OnInput = z.object({ on: z.enum(["1", "0"]), was: z.enum(["1", "0"]) });

/** Google on or off: off stops every call, the key stays saved. */
export async function setGoogleOn(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize("system");
    const p = OnInput.safeParse(Object.fromEntries(form));
    if (!p.success) return refuse("invalid");
    const on = p.data.on === "1";
    return prisma.$transaction(async (tx) => {
      await shown(tx, ON);
      const row = await tx.systemSetting.findUnique({ where: { key: ON }, select: { value: true } });
      const now = row?.value !== "off";
      if (now === on) return done(); // a second tap
      if (now !== (p.data.was === "1")) return refuse("stale");
      const value = on ? "on" : "off";
      await tx.systemSetting.upsert({ where: { key: ON }, create: { key: ON, value, updatedById: user.id }, update: { value, updatedById: user.id } });
      await audit(tx, actorOf(user), "app", { action: "system.maps.onoff", entityType: "setting", entityId: ON, summary: `Google ${value}`, before: { on: now }, after: { on } });
      return done("saved");
    });
  });
  if (result.ok) {
    wakeRoads();
    revalidatePath("/settings", "layout");
  }
  return result;
}

const LimitInput = z.object({ limit: z.string().max(10), was: z.string().max(40) });

/** The office's own cap of Google calls a day (each kind); empty = the free amount. */
export async function setDailyLimit(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize("system");
    const p = LimitInput.safeParse(Object.fromEntries(form));
    if (!p.success) return refuse("invalid");
    const text = p.data.limit.trim();
    if (text && (!/^\d{1,4}$/.test(text) || Number(text) < 1 || Number(text) > 9999)) return refuse("limitWrong", ["limit"]);
    return prisma.$transaction(async (tx) => {
      const was = await shown(tx, LIMIT);
      if (was !== p.data.was) return refuse("stale");
      const before = (await tx.systemSetting.findUnique({ where: { key: LIMIT }, select: { value: true } }))?.value || null;
      const after = text ? String(Number(text)) : null;
      if (before === after) return done("saved");
      // Empty means the free amount (dayLimit reads it so); the row stays.
      await tx.systemSetting.upsert({ where: { key: LIMIT }, create: { key: LIMIT, value: after ?? "", updatedById: user.id }, update: { value: after ?? "", updatedById: user.id } });
      await audit(tx, actorOf(user), "app", { action: "system.maps.limit", entityType: "setting", entityId: LIMIT, summary: `Google calls a day: ${after ?? "free amount"}`, before: { limit: before }, after: { limit: after } });
      return done("saved");
    });
  });
  if (result.ok) {
    wakeRoads();
    revalidatePath("/settings", "layout");
  }
  return result;
}

export type MakerAnswer = { ok: true; key: string } | { ok: false; say: Say };

/** A new key for the voice maker, shown this once; an older one ends with it. Only its SHA-256 is kept. */
export async function makeVoiceKey(was: string): Promise<MakerAnswer> {
  let key = "";
  const result = await guarded(async () => {
    const user = await authorize("system");
    const p = z.string().max(40).safeParse(was);
    if (!p.success) return refuse("invalid");
    return prisma.$transaction(async (tx) => {
      if ((await shown(tx, MAKER_KEY)) !== p.data) return refuse("stale");
      const had = !!(await tx.systemSetting.findUnique({ where: { key: MAKER_KEY }, select: { value: true } }))?.value;
      const made = newMakerKey();
      const value = hashOf(made);
      await tx.systemSetting.upsert({ where: { key: MAKER_KEY }, create: { key: MAKER_KEY, value, updatedById: user.id }, update: { value, updatedById: user.id } });
      // Whoever held the old key may have sent anything: all of it goes and is made anew.
      await tx.voiceLine.deleteMany({});
      await audit(tx, actorOf(user), "app", { action: "system.voiceKey.save", entityType: "setting", entityId: MAKER_KEY, summary: "Key for the voice maker made", before: { set: had }, after: { set: true } });
      key = made;
      return done();
    });
  });
  return result.ok && key ? { ok: true, key } : { ok: false, say: result.ok ? "failed" : result.say };
}

/** Takes the key away: the maker is shut out, and names are only written again. */
export async function removeVoiceKey(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize("system");
    const was = z.string().max(40).safeParse(form.get("was"));
    if (!was.success) return refuse("invalid");
    return prisma.$transaction(async (tx) => {
      if ((await shown(tx, MAKER_KEY)) !== was.data) return refuse("stale");
      if (!(await tx.systemSetting.findUnique({ where: { key: MAKER_KEY }, select: { value: true } }))?.value) return done("keyRemoved");
      await tx.systemSetting.update({ where: { key: MAKER_KEY }, data: { value: "", updatedById: user.id } });
      await tx.voiceLine.deleteMany({});
      await audit(tx, actorOf(user), "app", { action: "system.voiceKey.remove", entityType: "setting", entityId: MAKER_KEY, summary: "Key for the voice maker removed", before: { set: true }, after: { set: false } });
      return done("keyRemoved");
    });
  });
  if (result.ok) revalidatePath("/settings", "layout");
  return result;
}

const BOT = "telegram.botToken";
const BOT_TOKEN = /^\d{5,15}:[A-Za-z0-9_-]{30,80}$/;
const BotInput = z.object({ token: z.string().max(200).optional(), remove: z.enum(["1"]).optional(), was: z.string().max(40) });

/** Does the bot work now? Telegram knows the token, and the worker reads its messages. */
export async function checkBot(): Promise<ActionResult> {
  const result = await guarded(async () => {
    await authorize("system");
    const token = await getSecret(BOT);
    if (!token) return refuse("telegramOff");
    try {
      await telegramCall("getMe", {}, { token });
    } catch (err) {
      const code = err instanceof TelegramError ? err.code : 0;
      return refuse(code === 401 || code === 404 ? "botWrong" : "botNoReach");
    }
    const worker = await workerStatus(new Date());
    return worker.telegram === "polling" ? done("botOk") : refuse(worker.running ? "botElsewhere" : "botNoWorker");
  });
  revalidatePath("/settings/system");
  return result;
}

/** Saves (or with remove=1 takes away) the Telegram bot; Telegram is asked for its name first. */
export async function saveBot(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize("system");
    const p = BotInput.safeParse(Object.fromEntries(form));
    if (!p.success) return refuse("invalid");
    const remove = p.data.remove === "1";
    const token = (p.data.token ?? "").trim();
    let name = "";
    if (!remove) {
      if (!BOT_TOKEN.test(token)) return refuse("botWrong", ["token"]);
      try {
        const me = await telegramCall<{ username?: string }>("getMe", {}, { token });
        if (!me.username || !/^\w{3,64}$/.test(me.username)) return refuse("botWrong", ["token"]);
        name = me.username;
      } catch (err) {
        const code = err instanceof TelegramError ? err.code : 0;
        return code === 401 || code === 404 ? refuse("botWrong", ["token"]) : refuse("botNoReach");
      }
    }
    return prisma.$transaction(async (tx) => {
      if ((await shown(tx, BOT)) !== p.data.was) return refuse("stale");
      const had = (await tx.systemSetting.findUnique({ where: { key: BOT }, select: { secret: true } }))?.secret ?? false;
      if (remove && !had) return done("botRemoved");
      const old = (await tx.systemSetting.findUnique({ where: { key: BOT_NAME }, select: { value: true } }))?.value ?? "";
      // Numbers of messages belong to one bot: with another one they would mean other messages.
      if (had && old !== name) {
        await tx.telegramMessage.deleteMany({});
        await tx.livePlace.deleteMany({});
        await tx.alertDelivery.updateMany({ where: { messageId: { not: null } }, data: { messageId: null } });
      }
      const value = remove ? "" : sealSecret(token, BOT);
      await tx.systemSetting.upsert({ where: { key: BOT }, create: { key: BOT, value, secret: !remove, updatedById: user.id }, update: { value, secret: !remove, updatedById: user.id } });
      await tx.systemSetting.upsert({ where: { key: BOT_NAME }, create: { key: BOT_NAME, value: name, updatedById: user.id }, update: { value: name, updatedById: user.id } });
      await audit(tx, actorOf(user), "app", { action: remove ? "system.bot.remove" : "system.bot.save", entityType: "setting", entityId: BOT, summary: remove ? "Telegram bot removed" : `Telegram bot saved: @${name}`, before: { bot: old || "none" }, after: { bot: name || "none" } });
      return done(remove ? "botRemoved" : "botSaved");
    });
  });
  if (result.ok) revalidatePath("/settings", "layout");
  return result;
}
