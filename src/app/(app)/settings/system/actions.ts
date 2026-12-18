"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { SYSTEM_ADMINS, authorize } from "@/lib/authz";
import { errorState, formObject, type FormState } from "@/lib/forms";
import { sealSecret } from "@/lib/secret-box";
import { SETTING_SECTIONS } from "@/lib/system-settings-defs";
import { sectionsIn } from "@/lib/system-settings-ml";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { placeById, roadBetween, suggestPlaces } from "@/server/maps-search";
import { getSecret } from "@/server/system-settings";
import { isTwoFactorRequired, parsePolicy } from "@/lib/two-factor-policy";

// Global Administrator only. Saves one section of Settings → System configuration.
// Secret fields: empty input keeps the saved value; "Remove" deletes it; anything else is
// validated, encrypted and stored. Values never appear in the audit log, only the field names.
export async function saveSettingsSection(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(SYSTEM_ADMINS);
    const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
    const r = dict.system.result;
    const input = formObject(formData);
    const section = SETTING_SECTIONS.find((s) => s.id === input.section);
    if (!section) return { error: r.unknownSection };
    // Checks come from the English definitions; their messages in the person's language.
    const said = sectionsIn(locale).find((s) => s.id === section.id)!;
    const message = (key: string) => said.fields.find((f) => f.key === key)?.pattern?.message;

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
          fieldErrors[f.key] = r.chooseOption;
          continue;
        }
        changes.push({ key: f.key, secret: false, value: raw === allowed[0] ? null : raw });
        continue;
      }
      if (f.max && raw.length > f.max) {
        fieldErrors[f.key] = fmt(r.tooLong, { max: f.max });
        continue;
      }
      if (raw && f.pattern && !new RegExp(f.pattern.regex).test(raw)) {
        fieldErrors[f.key] = message(f.key) ?? f.pattern.message;
        continue;
      }
      const value = f.key === "telegram.botUsername" ? raw.replace(/^@/, "") : raw;
      changes.push({ key: f.key, secret: f.kind === "secret", value: value || null });
    }
    if (Object.keys(fieldErrors).length) return { error: r.fix, fieldErrors };

    // The map key is sent to browsers, so it must never be the server's own.
    if (section.id === "maps") {
      const next = async (key: string) => {
        const c = changes.find((x) => x.key === key);
        return c ? c.value : await getSecret(key);
      };
      const [server, map] = [(await next("maps.apiKey")) ?? process.env.GOOGLE_MAPS_API_KEY?.trim(), await next("maps.embedKey")];
      if (server && server === map) return { error: r.twoKeys, fieldErrors: { "maps.embedKey": r.twoKeysField } };
    }

    // Do not let the Global Administrator require two-step verification for themselves
    // before they have set it up (they would be sent to the setup page at once).
    const policy = changes.find((c) => c.key === "security.require2fa");
    if (policy && isTwoFactorRequired(parsePolicy(policy.value), actor.role) && !actor.twoFactorEnabled) {
      return { error: r.ownTwoStep, fieldErrors: { "security.require2fa": r.ownTwoStepField } };
    }

    const before = await prisma.systemSetting.findMany({ where: { key: { in: changes.map((c) => c.key) } } });
    const old = new Map(before.map((r) => [r.key, r]));
    const effective = changes.filter((c) => (c.secret ? c.value !== null || old.has(c.key) : (old.get(c.key)?.value ?? null) !== c.value));
    if (effective.length === 0) return { ok: true, message: r.nothing };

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
  return { ok: true, message: (await getDictionary()).system.result.saved };
}

// Checks the saved Telegram bot token with the Bot API's getMe method (free, read-only).
// It does not send any message.
export async function testTelegramBot(): Promise<FormState> {
  try {
    const actor = await authorize(SYSTEM_ADMINS);
    const r = (await getDictionary()).system.result;
    const token = await getSecret("telegram.botToken");
    if (!token) return { error: r.noToken };
    let res: Response;
    try {
      res = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    } catch {
      return { error: r.noTelegram };
    }
    const body = (await res.json().catch(() => null)) as { ok?: boolean; result?: { username?: string } } | null;
    await audit(prisma, { actorId: actor.id, action: "setting.telegram.check", entityType: "setting", entityId: "telegram", summary: `Telegram token check: ${body?.ok ? "valid" : "rejected"}` });
    if (!body?.ok) return { error: r.badToken };
    return { ok: true, message: fmt(r.tokenWorks, { bot: body.result?.username ?? "?" }) };
  } catch (err) {
    return errorState(err);
  }
}

// Checks the saved server key with one search, one place and one road (each taken from the day's free amount).
export async function testGoogleMaps(): Promise<FormState> {
  try {
    const actor = await authorize(SYSTEM_ADMINS);
    const r = (await getDictionary()).system.result;
    const session = crypto.randomUUID();
    const places = await suggestPlaces("Government Secretariat Thiruvananthapuram", session);
    const place = places.ok ? await placeById(places.value[0].id, session) : places;
    const road = await roadBetween({ latitude: 8.5241, longitude: 76.9366 }, { latitude: 9.9312, longitude: 76.2673 });
    const why = { "no-key": r.mapsNoKey, "used-up": r.mapsUsedUp, key: r.mapsKey, busy: r.mapsBusy, none: r.mapsNone } as const;
    const whyEn = { "no-key": "no key", "used-up": "used up", key: "key refused", busy: "no answer in time", none: "no answer" } as const;
    const say = (name: string, x: typeof place | typeof road) => `${name}: ${x.ok ? r.mapsWorks : why[x.why]}.`;
    const sayEn = (name: string, x: typeof place | typeof road) => `${name}: ${x.ok ? "works" : whyEn[x.why]}.`;
    const text = `${say("Places API (New)", place)} ${say("Routes API", road)}`;
    await audit(prisma, { actorId: actor.id, action: "setting.maps.check", entityType: "setting", entityId: "maps", summary: `Google Maps key check: ${sayEn("Places API (New)", place)} ${sayEn("Routes API", road)}` });
    return place.ok && road.ok ? { ok: true, message: `${text} ${r.mapsMapKey}` } : { error: text };
  } catch (err) {
    return errorState(err);
  }
}
