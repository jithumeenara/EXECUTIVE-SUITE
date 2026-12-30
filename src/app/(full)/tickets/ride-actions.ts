"use server";

import { revalidatePath } from "next/cache";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { isRidePurpose } from "@/lib/ride-link";
import { getLocale } from "@/i18n/server";
import { guardedCars } from "@/server/guarded";
import { mustSeeLeg } from "@/server/private";
import { decideRide, endRideLink, legOfLink, makeRideLink } from "@/server/ride-links";

type RideLinkAnswer = { result: ActionResult; made: { id: string; path: string } | null } | null;
const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};

/** Makes a link about the vehicle there. Its address is in this answer only: the server keeps a hash. */
export async function createRideLink(_: RideLinkAnswer, form: FormData): Promise<RideLinkAnswer> {
  let made: { id: string; path: string } | null = null;
  const result = await guardedCars(async () => {
    const user = await authorize();
    const purpose = str(form, "purpose");
    if (!isRidePurpose(purpose)) return refuse("invalid");
    const id = str(form, "id");
    await mustSeeLeg(user, str(form, "legId"));
    const r = await makeRideLink({ id, legId: str(form, "legId"), purpose, contactId: str(form, "contactId") }, user);
    if (!r.ok) return r.result;
    made = { id, path: `/ride/${r.token}${(await getLocale()) === "ml" ? "?l=ml" : ""}` };
    return { ok: true as const };
  });
  return { result, made };
}

export async function closeRideLink(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    await mustSeeLeg(user, await legOfLink(str(form, "id")));
    return endRideLink(str(form, "id"), user);
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** What was sent in through the link: taken ("1") or not. */
export async function answerRide(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    const yes = str(form, "yes");
    if (yes !== "1" && yes !== "0") return refuse("invalid");
    await mustSeeLeg(user, await legOfLink(str(form, "id")));
    return decideRide(str(form, "id"), str(form, "version"), yes === "1", user);
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
