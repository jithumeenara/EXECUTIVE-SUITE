"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { guarded } from "@/server/guarded";
import { savePerson, saveVehicle, switchPerson, switchVehicle } from "@/server/people";

// People and vehicles: every office login (authorize() with no power: signed in, active, known role).

const Uuid = z.string().uuid();
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

export async function submitPerson(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (id && !Uuid.safeParse(id).success) return refuse("invalid");
    const r = await savePerson(user, { id: id || undefined, name: str(form, "name"), role: str(form, "role"), phone: str(form, "phone"), phoneWas: str(form, "phoneWas"), version: str(form, "version") });
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
  // A new one goes back to the list; the list shows it without a reload.
  if (r.ok && !str(form, "id") && r.say === "personAdded") redirect("/settings/people");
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
