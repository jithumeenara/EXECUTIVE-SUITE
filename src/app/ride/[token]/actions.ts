"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { guardedCars } from "@/server/guarded";
import { allowLookup } from "@/server/maps-link";
import { rideByToken, sendRide } from "@/server/ride-links";
import { clientAddress } from "@/server/sign-in-guard";

/** Public on purpose: the one-time token is the key, no login. Without one that works, 20 tries a minute from one address. */
export async function sendRideDetails(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const given = form.get("token");
    const token = typeof given === "string" ? given : "";
    const open = (await rideByToken(token, new Date())).state === "open";
    if (!open && !allowLookup(`ride:${clientAddress(await headers())}`, Date.now(), 20)) return refuse("tooManySends");
    return sendRide(token, Object.fromEntries(["driver", "phone", "vehicle", "wait", "file"].map((k) => [k, form.get(k) ?? ""])));
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
