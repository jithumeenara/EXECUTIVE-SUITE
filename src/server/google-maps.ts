import "server-only";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { FREE_A_MONTH, MAPS_CALLS, dayLimit, monthLimit, type MapsCall } from "@/lib/google-maps";
import { todayKey } from "@/lib/time";
import { getSecret, getSetting } from "@/server/system-settings";

// The office's two Google Maps keys and how much of them is used.
//   maps.apiKey    the server's own: Places API (New) and Routes API. Never sent to a browser.
//   maps.embedKey  for the map shown on a page (Maps Embed API only). A browser has to have it, so it is
//                  another key, and it is given only to people who are signed in and may see the place.

/** Switched off in System configuration: every Google call stops, the keys stay saved. */
const mapsOff = cache(async () => (await getSetting("maps.enabled").catch(() => null)) === "off");

export const mapsSwitchedOff = mapsOff;

/** The key of the map page (Maps JavaScript API). A browser has to have it: in Google Cloud it is limited to this site's address. Given out only by /api/map-frame. */
export const browserKey = cache(async (): Promise<string | null> => {
  if (await mapsOff()) return null;
  const key = await getSecret("maps.browserKey").catch(() => null);
  // It is written into a page: letters, digits, - and _ only.
  return key && /^[A-Za-z0-9_-]{30,80}$/.test(key) ? key : null;
});

/** Is anything left of today's and this month's free amount? Takes nothing. */
export async function mapCallsLeft(call: MapsCall): Promise<boolean> {
  const day = todayKey();
  const count = (startsWith: string) => prisma.reminderLog.count({ where: { key: { startsWith } } });
  const [today, month] = await Promise.all([count(keyOf(call, day)), count(`maps:${call}:${day.slice(0, 8)}`)]);
  return today < dayLimit(call, await getSetting("maps.dailyLimit").catch(() => null)) && month < monthLimit(call);
}

export async function mapsKey(): Promise<string | null> {
  if (await mapsOff()) return null;
  return (await getSecret("maps.apiKey").catch(() => null)) || process.env.GOOGLE_MAPS_API_KEY?.trim() || null;
}

/** Is there a key, so that the Google buttons are worth showing? Read once per request. */
export const mapsReady = cache(async () => (await mapsKey()) !== null);
export const embedKey = async (): Promise<string | null> => ((await mapsOff()) ? null : getSecret("maps.embedKey").catch(() => null));

const keyOf = (call: MapsCall, day: string) => `maps:${call}:${day}:`;

/**
 * Takes one call from the office's allowance for today (IST), counted in reminder_log under a lock, so
 * look-ups at the same moment cannot go past it. Not ok when today's allowance is used up.
 */
export async function claimMapsCall(call: MapsCall): Promise<{ ok: boolean; limit: number }> {
  const limit = dayLimit(call, await getSetting("maps.dailyLimit").catch(() => null));
  const day = todayKey();
  const prefix = keyOf(call, day);
  const ok = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(724100002)`;
    if ((await tx.reminderLog.count({ where: { key: { startsWith: prefix } } })) >= limit) return false;
    // The free amount of the month is never passed: Google is not asked again until next month.
    if ((await tx.reminderLog.count({ where: { key: { startsWith: `maps:${call}:${day.slice(0, 8)}` } } })) >= monthLimit(call)) return false;
    await tx.reminderLog.create({ data: { key: `${prefix}${randomUUID()}` } });
    return true;
  });
  return { ok, limit };
}

/** Calls made today and this month (the log rows are never pruned, so the month is whole), for the settings page. */
export async function mapsUsage(): Promise<{ call: MapsCall; today: number; limit: number; month: number; free: number; stop: number }[]> {
  const setting = await getSetting("maps.dailyLimit").catch(() => null);
  const day = todayKey();
  const count = (startsWith: string) => prisma.reminderLog.count({ where: { key: { startsWith } } });
  return Promise.all(
    MAPS_CALLS.map(async (call) => ({ call, today: await count(keyOf(call, day)), limit: dayLimit(call, setting), month: await count(`maps:${call}:${day.slice(0, 8)}`), free: FREE_A_MONTH[call], stop: monthLimit(call) })),
  );
}
