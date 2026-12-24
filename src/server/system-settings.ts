import "server-only";
import { prisma } from "@/lib/db";
import { openSecret } from "@/lib/secret-box";

// Values set in System configuration. Secrets are sealed with SETTINGS_ENCRYPTION_KEY and are
// opened only here, for server code; they never go to the browser, logs or the audit log.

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
