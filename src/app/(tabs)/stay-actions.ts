"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { dmy } from "@/i18n/format";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { may } from "@/lib/roles";
import { BASE_LABEL_MAX, isBaseKind, isStayKind, nightsOf, type StayKind } from "@/lib/stay-rules";
import { addDaysKey, todayKey } from "@/lib/time";
import { audit } from "@/server/audit";
import { sittingDays } from "@/server/parliament";
import { dropPlace, endBase, saveBase } from "@/server/bases";
import { guardedCars } from "@/server/guarded";
import { placeRow, readPlace } from "@/server/places";

// Homes, offices and where the member sleeps: every office login may, like the member's other details.
// The history says that a place changed, never the address of the home.

const text = (f: FormData, k: string, max = 2000) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
};

/** Add or change a home or an office. */
export async function submitBase(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guardedCars(async () => {
    const user = await authorize();
    const id = text(form, "id", 40);
    const kind = text(form, "kind", 10);
    if ((id && !isUuid(id)) || !isBaseKind(kind)) return refuse("invalid");
    const label = text(form, "label", 200).replace(/\s+/g, " ").trim();
    if (label.length > BASE_LABEL_MAX) return refuse("invalid", ["label"]);
    const typed = text(form, "place");
    if (!typed) return refuse("placeMissing", ["place"]);
    // A place that was not changed is kept without a new look-up.
    const p = id && typed === text(form, "placeWas") ? ({ ok: true, found: null } as const) : await readPlace(typed, user.id);
    if (!p.ok) return refuse(p.say, ["place"]);
    // Only the Global Admin chooses who is in charge; saveBase checks the role again.
    const asked = may(user.role, "accounts") && form.has("inCharge");
    const inCharge = asked ? text(form, "inCharge", 40) : "";
    if (inCharge && !isUuid(inCharge)) return refuse("invalid");
    return saveBase(user, { id: id || null, version: text(form, "version", 40), kind, label, found: p.found, usual: text(form, "usual", 1) === "1", inChargeId: asked ? inCharge || null : undefined });
  });
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  redirect("/settings/bases");
}

/** Takes a home or an office off the list, after the question. */
export async function removeBase(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guardedCars(async () => {
    const user = await authorize();
    const id = text(form, "id", 40);
    if (!isUuid(id)) return refuse("invalid");
    return endBase(user, id, text(form, "version", 40));
  });
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  redirect("/settings/bases");
}

/** Where the member sleeps, for one night or several; the days after start there. */
export async function saveStay(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guardedCars(async () => {
    const user = await authorize();
    const night = text(form, "night", 10);
    // The id of a home or office, or the kind alone ("away", "private", or a home or office not filled in yet).
    const choice = text(form, "kind", 40);
    if (!isStayKind(choice) && !isUuid(choice)) return refuse("stayMissing", ["kind"]);
    const away = choice === "away";
    // Private: whatever was typed about the place is neither read nor kept.
    const hidden = choice === "private";
    const nights = nightsOf(night, text(form, "until", 10) || night, todayKey());
    if (!nights) return refuse("stayDatesWrong", ["until"]);
    const typed = text(form, "place");
    if (away && !typed) return refuse("stayPlaceMissing", ["place"]);
    const keep = away && typed === text(form, "placeWas");
    const found = away && !keep ? await readPlace(typed, user.id) : ({ ok: true, found: null } as const);
    if (!found.ok) return refuse(found.say, ["place"]);
    const note = away ? text(form, "note", 200).replace(/\s+/g, " ") || null : null;
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('night-stays'))`;
      const member = await tx.member.findUnique({ where: { id: 1 }, select: { dayStart: true, startBaseId: true } });
      if (!member) return refuse("memberFirst");
      const base = isUuid(choice) ? await tx.memberBase.findUnique({ where: { id: choice }, select: { id: true, kind: true, endedAt: true } }) : null;
      if (isUuid(choice) && !base) return refuse("stale");
      if (!away && !hidden && !base && (await tx.memberBase.count({ where: { kind: choice, endedAt: null } }))) return refuse("stale");
      const kind = (base?.kind ?? choice) as StayKind;
      const baseId = base?.id ?? null;
      const days = nights.map((n) => new Date(`${n}T00:00:00Z`));
      const rows = await tx.nightStay.findMany({ where: { night: { in: days } }, orderBy: { night: "asc" } });
      const cur = rows.find((r) => r.night.getTime() === days[0].getTime());
      if (base?.endedAt && cur?.baseId !== baseId) return refuse("stale");
      if ((cur?.updatedAt.toISOString() ?? "") !== text(form, "was")) return refuse("stale");
      // The sheet showed the first night only: another stay later in the range is not replaced unasked.
      const others = rows.filter((r) => r !== cur && (r.kind !== cur?.kind || r.baseId !== cur?.baseId || r.placeId !== cur?.placeId || r.note !== cur?.note));
      if (others.length && text(form, "anyway", 1) !== "1") return { ok: false as const, say: "stayTaken" as const, confirm: true, lines: others.map((r) => dmy(r.night.toISOString().slice(0, 10))) };
      const before = others.length ? { nightsReplaced: others.map((r) => r.night.toISOString().slice(0, 10)) } : undefined;
      const range = nights.length > 1 ? `nights ${nights[0]} to ${nights[nights.length - 1]}` : `night of ${night}`;
      // Before a Parliament day the usual is Delhi, so the choice itself is kept.
      const sitting = (await sittingDays(tx, addDaysKey(nights[0], 1), addDaysKey(nights[nights.length - 1], 1))).size;
      if (!away && !sitting && (member.startBaseId ? baseId === member.startBaseId : !baseId && kind === member.dayStart)) {
        // As usual again: nothing needs to be kept.
        const { count } = await tx.nightStay.deleteMany({ where: { night: { in: days } } });
        if (count) await audit(tx, actorOf(user), "app", { action: "stay.usual", entityType: "stay", entityId: night, summary: `Stay for the ${range}: as usual (${kind})`, before });
        return done("saved");
      }
      if (keep && !cur?.placeId) return refuse("stale");
      const placeId = away ? (keep ? cur!.placeId : await placeRow(tx, found.found, user.id)) : null;
      const data = { kind, baseId, placeId, note, byId: user.id, updatedAt: new Date() };
      for (const d of days) await tx.nightStay.upsert({ where: { night: d }, create: { night: d, ...data }, update: data });
      if (hidden) for (const old of new Set(rows.flatMap((x) => x.placeId ?? []))) await dropPlace(tx, old);
      await audit(tx, actorOf(user), "app", { action: "stay.save", entityType: "stay", entityId: night, summary: `Stay for the ${range}: ${away ? "away" : kind}`, before, after: { kind, nights: nights.length } });
      return done("saved");
    });
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}
