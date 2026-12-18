import "server-only";
import { reminderSettings, type ReminderSettings } from "@/lib/reminders";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { openSecret } from "@/lib/secret-box";
import { SETTING_FIELDS, type SettingView } from "@/lib/system-settings-defs";
import { parsePolicy, type TwoFactorPolicy } from "@/lib/two-factor-policy";
import { TRAVEL_SETTING_KEYS, travelDefaults, type TravelDefaults } from "@/lib/travel-defaults";

/** What the System configuration page may show. Secret values are reported only as set / not set. */
export async function getSettingViews(): Promise<Record<string, SettingView>> {
  const rows = await prisma.systemSetting.findMany({ include: { updatedBy: { select: { name: true } } } });
  const out: Record<string, SettingView> = {};
  for (const r of rows) {
    if (!SETTING_FIELDS[r.key]) continue;
    out[r.key] = {
      set: true,
      value: r.secret ? undefined : r.value,
      updatedAt: r.updatedAt.toISOString(),
      updatedBy: r.updatedBy?.name ?? null,
    };
  }
  return out;
}

/** A plain (non-secret) setting, or null. */
export async function getSetting(key: string): Promise<string | null> {
  const row = await prisma.systemSetting.findUnique({ where: { key } });
  return row && !row.secret ? row.value : null;
}

/** A decrypted secret, for server code that needs it (never send it to the browser). */
export async function getSecret(key: string): Promise<string | null> {
  const row = await prisma.systemSetting.findUnique({ where: { key } });
  return row?.secret ? openSecret(row.value, key) : null;
}

export async function getOrganisationName(): Promise<string> {
  return (await getSetting("org.name")) || "Office Management";
}

/** Who must use two-step verification. Read once per request. */
export const getTwoFactorPolicy = cache(async (): Promise<TwoFactorPolicy> => parsePolicy(await getSetting("security.require2fa")));

export async function getReminderSettings(): Promise<ReminderSettings> {
  const [morning, evening, departureLead] = await Promise.all([getSetting("reminders.morning"), getSetting("reminders.evening"), getSetting("reminders.departureLead")]);
  return reminderSettings({ morning, evening, departureLead });
}

/** Travel defaults from System configuration → Travel (src/lib/travel-defaults.ts). */
export const getTravelDefaults = cache(async (): Promise<TravelDefaults> => {
  const rows = await prisma.systemSetting.findMany({ where: { key: { in: TRAVEL_SETTING_KEYS.map(([k]) => k) }, secret: false }, select: { key: true, value: true } });
  return travelDefaults(Object.fromEntries(rows.map((r) => [r.key, r.value])));
});

export const DEFAULT_SPEED_ALERT_KMH = 70;

/** Average speed (km/h) above which an arrival raises an alert. */
export async function getSpeedAlertKmh(): Promise<number> {
  const v = Number(await getSetting("travel.speedAlertKmh"));
  return Number.isFinite(v) && v >= 30 && v <= 150 ? v : DEFAULT_SPEED_ALERT_KMH;
}
