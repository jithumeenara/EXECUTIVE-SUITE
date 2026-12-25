"use server";

import { revalidatePath } from "next/cache";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { dmy } from "@/i18n/format";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isStayKind, nightsOf } from "@/lib/stay-rules";
import { todayKey } from "@/lib/time";
import { audit } from "@/server/audit";
import { guarded } from "@/server/guarded";
import { placeRow, readPlace, type Found } from "@/server/places";

// Home, office and where the member sleeps: every office login may, like the member's other details.
// The history says that a place changed, never the address of the home.

const text = (f: FormData, k: string, max = 2000) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
};

/** The home, the office, and from which of them a day usually starts. */
export async function saveBases(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const usual = text(form, "usual");
    if (usual !== "home" && usual !== "office") return refuse("invalid", ["usual"]);
    // A place that was not changed is kept without a new look-up.
    const found: Partial<Record<"home" | "office", Found | null>> = {};
    for (const k of ["home", "office"] as const) {
      const typed = text(form, k);
      if (typed === text(form, `${k}Was`)) continue;
      const p = await readPlace(typed || null, user.id);
      if (!p.ok) return refuse(p.say, [k]);
      found[k] = p.found;
    }
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('member'))`;
      const cur = await tx.member.findUnique({ where: { id: 1 }, select: { updatedAt: true, dayStart: true, homePlaceId: true, officePlaceId: true } });
      if (!cur) return refuse("memberFirst");
      if (cur.updatedAt.toISOString() !== text(form, "was")) return refuse("stale");
      const changed = [...Object.keys(found), ...(cur.dayStart === usual ? [] : ["usual start"])];
      if (!changed.length) return done("saved");
      // A place of its own, never one of a programme: moving that one on the map must not move the home.
      const own = async (f: Found | null) => {
        if (!f) return null;
        return (await tx.place.create({ data: { name: f.name, latitude: f.latitude, longitude: f.longitude, googlePlaceId: f.googlePlaceId, address: f.address, updatedById: user.id }, select: { id: true } })).id;
      };
      await tx.member.update({
        where: { id: 1 },
        data: { dayStart: usual, updatedById: user.id, ...(found.home !== undefined ? { homePlaceId: await own(found.home) } : {}), ...(found.office !== undefined ? { officePlaceId: await own(found.office) } : {}) },
      });
      // An address that is not used any more does not stay behind.
      const old = [found.home !== undefined ? cur.homePlaceId : null, found.office !== undefined ? cur.officePlaceId : null].filter((x) => x !== null);
      if (old.length) await tx.place.deleteMany({ where: { id: { in: old }, homeOf: { none: {} }, officeOf: { none: {} }, programmes: { none: {} }, tripsFrom: { none: {} }, nights: { none: {} } } });
      await audit(tx, actorOf(user), "app", { action: "member.bases", entityType: "member", entityId: "1", summary: `Home and office changed: ${changed.join(", ")}` });
      return done("saved");
    });
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

/** Where the member sleeps, for one night or several; the days after start there. */
export async function saveStay(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const night = text(form, "night", 10);
    const kind = text(form, "kind", 10);
    if (!isStayKind(kind)) return refuse("stayMissing", ["kind"]);
    const nights = nightsOf(night, text(form, "until", 10) || night, todayKey());
    if (!nights) return refuse("stayDatesWrong", ["until"]);
    const typed = text(form, "place");
    if (kind === "away" && !typed) return refuse("stayPlaceMissing", ["place"]);
    const keep = kind === "away" && typed === text(form, "placeWas");
    const found = kind === "away" && !keep ? await readPlace(typed, user.id) : ({ ok: true, found: null } as const);
    if (!found.ok) return refuse(found.say, ["place"]);
    const note = kind === "away" ? text(form, "note", 200).replace(/\s+/g, " ") || null : null;
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('night-stays'))`;
      const member = await tx.member.findUnique({ where: { id: 1 }, select: { dayStart: true } });
      if (!member) return refuse("memberFirst");
      const days = nights.map((n) => new Date(`${n}T00:00:00Z`));
      const rows = await tx.nightStay.findMany({ where: { night: { in: days } }, orderBy: { night: "asc" } });
      const cur = rows.find((r) => r.night.getTime() === days[0].getTime());
      if ((cur?.updatedAt.toISOString() ?? "") !== text(form, "was")) return refuse("stale");
      // The sheet showed the first night only: another stay later in the range is not replaced unasked.
      const others = rows.filter((r) => r !== cur && (r.kind !== cur?.kind || r.placeId !== cur?.placeId || r.note !== cur?.note));
      if (others.length && text(form, "anyway", 1) !== "1") return { ok: false as const, say: "stayTaken" as const, confirm: true, lines: others.map((r) => dmy(r.night.toISOString().slice(0, 10))) };
      const before = others.length ? { nightsReplaced: others.map((r) => r.night.toISOString().slice(0, 10)) } : undefined;
      const range = nights.length > 1 ? `nights ${nights[0]} to ${nights[nights.length - 1]}` : `night of ${night}`;
      if (kind === member.dayStart) {
        // As usual again: nothing needs to be kept.
        const { count } = await tx.nightStay.deleteMany({ where: { night: { in: days } } });
        if (count) await audit(tx, actorOf(user), "app", { action: "stay.usual", entityType: "stay", entityId: night, summary: `Stay for the ${range}: as usual (${kind})`, before });
        return done("saved");
      }
      if (keep && !cur?.placeId) return refuse("stale");
      const placeId = kind === "away" ? (keep ? cur!.placeId : await placeRow(tx, found.found, user.id)) : null;
      const data = { kind, placeId, note, byId: user.id, updatedAt: new Date() };
      for (const d of days) await tx.nightStay.upsert({ where: { night: d }, create: { night: d, ...data }, update: data });
      await audit(tx, actorOf(user), "app", { action: "stay.save", entityType: "stay", entityId: night, summary: `Stay for the ${range}: ${kind === "away" ? "away" : kind}`, before, after: { kind, nights: nights.length } });
      return done("saved");
    });
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}
