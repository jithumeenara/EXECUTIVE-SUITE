"use server";

import { revalidatePath } from "next/cache";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { checkCar, checkUntil } from "@/lib/car-form";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { maskPhones } from "@/lib/mask-phones";
import { parseDateKey } from "@/lib/time";
import { BREAK_MAX, BREAK_MIN, BREAK_WORDS_MAX, isBreakKind, isBreakNow } from "@/lib/trip-break";
import { inApp } from "@/server/alert-settle";
import { planBreakIn, roadTo, sayBreakIn, type BreakSaid } from "@/server/breaks";
import { saveCarIn, stopCarIn } from "@/server/car-choices";
import { homePoint } from "@/server/day-cars";
import { guarded, guardedCars } from "@/server/guarded";
import { shareHereIn } from "@/server/on-way-here";
import { mustSee } from "@/server/private";

// The car of a day or a programme, and a break on the way (UPDATE9). Every action: authorize, check, one
// transaction with the audit line, then revalidate.

const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};

/** The car sheet: for the day (`day`, `until`), from a programme on, or only there. */
export async function saveCar(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    const [programmeId, day] = [str(form, "programmeId"), str(form, "day")];
    if (programmeId ? !isUuid(programmeId) : !parseDateKey(day)) return refuse("invalid");
    if (programmeId) await mustSee(user, programmeId);
    const c = checkCar({ kind: str(form, "kind"), driver: str(form, "driver"), vehicle: str(form, "vehicle"), words: str(form, "words") });
    if (!c.ok) return refuse(c.say, c.fields);
    const until = programmeId || str(form, "span") !== "until" ? null : checkUntil(day, str(form, "until"));
    if (until === "bad") return refuse("carUntil", ["until"]);
    const home = await homePoint();
    return prisma.$transaction((tx) => saveCarIn(tx, user, programmeId ? { programmeId, onlyHere: str(form, "span") === "only" } : { day }, c.value, until, str(form, "version"), new Date(), home));
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function stopCar(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    const [id, day] = [str(form, "id"), str(form, "day")];
    if (!isUuid(id) || !parseDateKey(day)) return refuse("invalid");
    const its = (await prisma.carChoice.findUnique({ where: { id }, select: { programmeId: true } }))?.programmeId;
    if (its) await mustSee(user, its);
    return prisma.$transaction((tx) => stopCarIn(tx, user, id, day, new Date()));
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

const minutesOf = (form: FormData): number | null => {
  const own = str(form, "own").trim();
  const v = own || str(form, "minutes");
  const n = /^\d{1,3}$/.test(v) ? Number(v) : 0;
  return n >= BREAK_MIN && n <= BREAK_MAX ? n : null;
};

/** The cup on the way: a break is planned, changed or taken off. */
export async function planBreak(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "programmeId");
    if (!isUuid(id)) return refuse("invalid");
    await mustSee(user, id);
    const off = str(form, "off") === "1";
    const minutes = minutesOf(form);
    const kind = str(form, "kind");
    const place = str(form, "place").replace(/\s+/g, " ").trim();
    if (!off && !minutes) return refuse("breakLength", ["own"]);
    if (!off && !isBreakKind(kind)) return refuse("invalid", ["kind"]);
    if (place.length > 120) return refuse("invalid", ["place"]);
    if (maskPhones(place) !== place) return refuse("noPhoneHere", ["place"]);
    const way = await roadTo(id);
    const b = !off && minutes && isBreakKind(kind) ? { minutes, kind, place: place || null, onWay: str(form, "when") !== "before" } : null;
    return prisma.$transaction(async (tx) => (await planBreakIn(tx, inApp(user), id, str(form, "version"), b, way, new Date())).r);
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** They stop now, for so many minutes; that was a mistake (`back`); or they go on already (`go`). Only for somebody who is with them. */
export async function sayBreak(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "programmeId");
    if (!isUuid(id)) return refuse("invalid");
    await mustSee(user, id);
    let act: BreakSaid;
    if (str(form, "back") === "1") act = "back";
    else if (str(form, "go") === "1") act = "go";
    else {
      const minutes = minutesOf(form);
      if (!minutes) return refuse("breakLength", ["own"]);
      const kind = str(form, "kind");
      if (kind && !isBreakNow(kind)) return refuse("invalid", ["kind"]);
      const words = str(form, "words").replace(/\s+/g, " ").trim();
      if (words.length > BREAK_WORDS_MAX) return refuse("invalid", ["words"]);
      if (maskPhones(words) !== words) return refuse("noPhoneHere", ["words"]);
      act = { minutes, kind: isBreakNow(kind) ? kind : null, words: words || null };
    }
    const { road } = await roadTo(id);
    const r = await prisma.$transaction((tx) => sayBreakIn(tx, inApp(user), id, act, road, new Date()));
    return r.ok ? { ok: true as const, say: r.say ?? ("undone" as const) } : r;
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Where they are now, sent once from the phone of somebody who is with them. */
export async function shareHere(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "programmeId");
    const [lat, lng, exact] = ["lat", "lng", "exact"].map((k) => (/^-?\d{1,7}(\.\d{1,20})?$/.test(str(form, k)) ? Number(str(form, k)) : NaN));
    if (!isUuid(id) || ![lat, lng, exact].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || exact < 0) return refuse("invalid");
    await mustSee(user, id);
    return prisma.$transaction((tx) => shareHereIn(tx, inApp(user), id, { lat, lng }, exact, new Date()));
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
