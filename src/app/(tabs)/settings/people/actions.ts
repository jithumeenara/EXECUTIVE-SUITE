"use server";

import { revalidatePath } from "next/cache";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { may } from "@/lib/roles";
import { guarded, guardedCars } from "@/server/guarded";
import { addPersonLogin, deletePerson, dropVehiclePhoto, savePerson, saveVehicle, switchPerson, switchVehicle } from "@/server/people";
import { dropLink } from "@/server/telegram/links";
import { storePhoto } from "@/server/uploads";
import { removePaper, savePaper } from "@/server/vehicle-papers";

// People and vehicles: every office login (authorize() with no power: signed in, active, known role).

const Uuid = z.string().uuid();
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

const loginOf = (f: FormData) => ({ username: str(f, "username"), password: f.get("password"), label: str(f, "label"), until: "", addsPeople: f.get("addsPeople") === "1", addsLogins: f.get("addsLogins") === "1", addsMember: f.get("addsMember") === "1" });

export async function submitPerson(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guardedCars(async () => {
    const user = await authorize();
    const ga = may(user.role, "accounts");
    const id = str(form, "id");
    const base = str(form, "base");
    if ((id && !Uuid.safeParse(id).success) || (base && !Uuid.safeParse(base).success)) return refuse("invalid");
    const ids = (k: string) => form.getAll(k).map(String).filter(Boolean).slice(0, 50);
    if (![...ids("inCharge"), ...ids("inChargeWas")].every((x) => Uuid.safeParse(x).success)) return refuse("invalid");
    const on = (k: string) => form.get(k) === "1";
    const r = await savePerson(user, {
      id: id || undefined,
      name: str(form, "name"),
      phone: str(form, "phone"),
      phoneWas: str(form, "phoneWas"),
      drives: on("drives"),
      ownStaff: on("ownStaff"),
      designation: str(form, "designation"),
      standIn: on("standIn"),
      until: str(form, "until"),
      licence: str(form, "licence"),
      licenceUntil: str(form, "licenceUntil"),
      base,
      inCharge: ga && on("inChargeAsked") ? ids("inCharge") : undefined,
      inChargeWas: ids("inChargeWas"),
      version: str(form, "version"),
      photo: form.get("file"),
      login: !id && on("login") ? loginOf(form) : undefined,
      // Only the Global Admin's form has these and who is in charge; savePerson checks the role again.
      leader: ga && str(form, "leaderAsked") === "1" ? on("leader") : undefined,
      leaderReplace: str(form, "leaderReplace") || undefined,
      isMember: str(form, "memberAsked") === "1" ? on("isMember") : undefined,
    });
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
  // A new one goes back to the list; the list shows it without a reload.
  if (r.ok && !str(form, "id") && r.say === "personAdded") redirect("/settings/people");
  return r;
}

/** A login for somebody in the list: whoever may add logins, checked in addPersonLogin. */
export async function addLoginTo(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const id = Uuid.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    const r = await addPersonLogin(user, id.data, loginOf(form));
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}

/** Deletes a person (somebody with a login: only the Global Admin, checked in deletePerson). */
export async function removePerson(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guardedCars(async () => {
    const user = await authorize();
    const id = Uuid.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    const r = await deletePerson(user, id.data, str(form, "version"));
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
  if (r.ok) redirect("/settings/people");
  return r;
}

export async function submitVehicle(_: ActionState, form: FormData): Promise<ActionResult> {
  let added: string | undefined;
  const r = await guardedCars(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const driver = str(form, "driver");
    if ((id && !Uuid.safeParse(id).success) || (driver && !Uuid.safeParse(driver).success)) return refuse("invalid");
    const file = form.get("file");
    const p = file instanceof File && file.size ? await storePhoto(file) : null;
    if (p && !p.ok) return p.r;
    const { id: made, ...r } = await saveVehicle(user, { offices: form.getAll("office"), photo: p?.photo, id: id || undefined, name: str(form, "name"), number: str(form, "number"), driver, usual: str(form, "usual"), version: str(form, "version") });
    added = made;
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
  // A new one goes on to its own page, where its papers are added.
  if (added) redirect(`/settings/people/vehicle/${added}` as Route);
  return r;
}

export async function submitPaper(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const vehicle = Uuid.safeParse(form.get("vehicle"));
    if (!vehicle.success) return refuse("invalid");
    const r = await savePaper(user, { vehicleId: vehicle.data, kind: str(form, "kind"), label: str(form, "label"), until: str(form, "until"), version: str(form, "version"), file: form.get("file") });
    if (r.ok) revalidatePath("/settings", "layout");
    return r;
  });
}

export async function dropPaper(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const id = Uuid.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    const r = await removePaper(user, id.data, str(form, "version"));
    revalidatePath("/settings", "layout");
    return r;
  });
}

export async function togglePerson(_: ActionState, form: FormData): Promise<ActionResult> {
  return guardedCars(async () => {
    const user = await authorize();
    const id = Uuid.safeParse(form.get("id"));
    const on = form.get("on");
    if (!id.success || (on !== "1" && on !== "0")) return refuse("invalid");
    const r = await switchPerson(user, id.data, on === "1");
    revalidatePath("/", "layout");
    return r;
  });
}

export async function toggleVehicle(_: ActionState, form: FormData): Promise<ActionResult> {
  return guardedCars(async () => {
    const user = await authorize();
    const id = Uuid.safeParse(form.get("id"));
    const on = form.get("on");
    if (!id.success || (on !== "1" && on !== "0")) return refuse("invalid");
    const r = await switchVehicle(user, id.data, on === "1");
    revalidatePath("/", "layout");
    return r;
  });
}

/** Ends the Telegram chat of somebody without a login (a lost phone, a wrong number). */
export async function endPersonLink(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const id = z.uuid().safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    await prisma.$transaction((tx) => dropLink(tx, { personId: id.data }, actorOf(user), "app", "by the office"));
    revalidatePath("/settings", "layout");
    return done("telegramEnded");
  });
}

/** The photo of a vehicle is taken away. */
export async function removeVehiclePhoto(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const id = Uuid.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    const r = await dropVehiclePhoto(user, id.data, str(form, "version"));
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}
