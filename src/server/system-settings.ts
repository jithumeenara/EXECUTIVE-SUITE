import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { openSecret } from "@/lib/secret-box";
import { SETTING_FIELDS, type SettingView } from "@/lib/system-settings-defs";
import { parsePolicy, type TwoFactorPolicy } from "@/lib/two-factor-policy";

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
