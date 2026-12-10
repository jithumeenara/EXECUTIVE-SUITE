"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { SYSTEM_ADMINS, authorize } from "@/lib/authz";
import { errorState, formObject, type FormState } from "@/lib/forms";
import { sealSecret } from "@/lib/secret-box";
import { SETTING_SECTIONS } from "@/lib/system-settings-defs";
import { getSecret } from "@/server/system-settings";
import { isTwoFactorRequired, parsePolicy } from "@/lib/two-factor-policy";

// Global Administrator only. Saves one section of Settings → System configuration.
// Secret fields: empty input keeps the saved value; "Remove" deletes it; anything else is
// validated, encrypted and stored. Values never appear in the audit log, only the field names.
export async function saveSettingsSection(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(SYSTEM_ADMINS);
    const input = formObject(formData);
    const section = SETTING_SECTIONS.find((s) => s.id === input.section);
    if (!section) return { error: "Unknown settings section." };

    type Change = { key: string; secret: boolean; value: string | null };
    const changes: Change[] = [];
    const fieldErrors: Record<string, string> = {};

    for (const f of section.fields) {
      const raw = (input[f.key] ?? "").trim();
      if (f.kind === "secret" && input[`clear:${f.key}`] === "on") {
        changes.push({ key: f.key, secret: true, value: null });
        continue;
      }
      if (f.kind === "secret" && raw === "") continue; // keep what is saved
      if (f.kind === "choice") {
        const allowed = f.options?.map((o) => o.value) ?? [];
        if (!allowed.includes(raw)) {
          fieldErrors[f.key] = "Choose one of the options.";
          continue;
        }
        changes.push({ key: f.key, secret: false, value: raw === allowed[0] ? null : raw });
        continue;
      }
      if (f.max && raw.length > f.max) {
        fieldErrors[f.key] = `Use at most ${f.max} characters.`;
        continue;
      }
      if (raw && f.pattern && !new RegExp(f.pattern.regex).test(raw)) {
        fieldErrors[f.key] = f.pattern.message;
        continue;
      }
      const value = f.key === "telegram.botUsername" ? raw.replace(/^@/, "") : raw;
      changes.push({ key: f.key, secret: f.kind === "secret", value: value || null });
    }
    if (Object.keys(fieldErrors).length) return { error: "Please correct the highlighted fields.", fieldErrors };

    // Do not let the Global Administrator require two-step verification for themselves
    // before they have set it up (they would be sent to the setup page at once).
    const policy = changes.find((c) => c.key === "security.require2fa");
    if (policy && isTwoFactorRequired(parsePolicy(policy.value), actor.role) && !actor.twoFactorEnabled) {
      return { error: "Turn on two-step verification for your own account first (Settings → Two-step verification).", fieldErrors: { "security.require2fa": "Set it up for yourself first." } };
    }

    const before = await prisma.systemSetting.findMany({ where: { key: { in: changes.map((c) => c.key) } } });
    const old = new Map(before.map((r) => [r.key, r]));
    const effective = changes.filter((c) => (c.secret ? c.value !== null || old.has(c.key) : (old.get(c.key)?.value ?? null) !== c.value));
    if (effective.length === 0) return { ok: true, message: "Nothing changed." };

    await prisma.$transaction(async (tx) => {
      for (const c of effective) {
        if (c.value === null) {
          await tx.systemSetting.deleteMany({ where: { key: c.key } });
        } else {
          const value = c.secret ? sealSecret(c.value, c.key) : c.value;
          await tx.systemSetting.upsert({
            where: { key: c.key },
            create: { key: c.key, value, secret: c.secret, updatedById: actor.id },
            update: { value, secret: c.secret, updatedById: actor.id },
          });
        }
      }
      const names = effective.map((c) => `${c.key}${c.value === null ? " (removed)" : ""}`).join(", ");
      await audit(tx, { actorId: actor.id, action: "setting.update", entityType: "setting", entityId: section.id, summary: `${section.title}: ${names}` });
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}

// Checks the saved Telegram bot token with the Bot API's getMe method (free, read-only).
// It does not send any message.
export async function testTelegramBot(): Promise<FormState> {
  try {
    const actor = await authorize(SYSTEM_ADMINS);
    const token = await getSecret("telegram.botToken");
    if (!token) return { error: "Save a bot token first." };
    let res: Response;
    try {
      res = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    } catch {
      return { error: "Could not reach Telegram. Check the server's internet connection." };
    }
    const body = (await res.json().catch(() => null)) as { ok?: boolean; result?: { username?: string } } | null;
    await audit(prisma, { actorId: actor.id, action: "setting.telegram.check", entityType: "setting", entityId: "telegram", summary: `Telegram token check: ${body?.ok ? "valid" : "rejected"}` });
    if (!body?.ok) return { error: "Telegram rejected the token. Copy it again from @BotFather." };
    return { ok: true, message: `Token works: the bot is @${body.result?.username ?? "unknown"}.` };
  } catch (err) {
    return errorState(err);
  }
}
