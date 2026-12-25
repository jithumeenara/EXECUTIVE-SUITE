"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { guarded } from "@/server/guarded";
import { addPersonLogin, deletePerson, savePerson, saveVehicle, switchPerson, switchVehicle } from "@/server/people";
import { dropLink } from "@/server/telegram/links";

// People and vehicles: every office login (authorize() with no power: signed in, active, known role).

const Uuid = z.string().uuid();
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

const loginOf = (f: FormData) => ({ username: str(f, "username"), password: f.get("password"), label: str(f, "label"), until: str(f, "loginUntil") });

export async function submitPerson(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (id && !Uuid.safeParse(id).success) return refuse("invalid");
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
      version: str(form, "version"),
      photo: form.get("file"),
      login: !id && on("login") ? loginOf(form) : undefined,
    });
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
  // A new one goes back to the list; the list shows it without a reload.
  if (r.ok && !str(form, "id") && r.say === "personAdded") redirect("/settings/people");
  return r;
}

/** A login for somebody in the list: the Global Admin only, checked here. */
export async function addLoginTo(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const id = Uuid.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    const r = await addPersonLogin(user, id.data, loginOf(form));
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}

/** Deletes a person (somebody with a login: only the Global Admin, checked in deletePerson). */
export async function removePerson(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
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
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const driver = str(form, "driver");
    if ((id && !Uuid.safeParse(id).success) || (driver && !Uuid.safeParse(driver).success)) return refuse("invalid");
    const r = await saveVehicle(user, { id: id || undefined, name: str(form, "name"), number: str(form, "number"), driver, version: str(form, "version") });
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
  if (r.ok && !str(form, "id") && r.say === "vehicleAdded") redirect("/settings/people");
  return r;
}

export async function togglePerson(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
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
  return guarded(async () => {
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
