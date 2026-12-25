"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult, ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { getLocale } from "@/i18n/server";
import { guarded } from "@/server/guarded";
import { endLink, makeLink } from "@/server/organiser-links";

type MadeLink = { path: string; until: string; id: string };
type LinkAnswer = { result: ActionResult; made: MadeLink | null } | null;

const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};

/** Makes a link for an organiser. Its address is in this answer only: the server keeps a hash. */
export async function createOrganiserLink(_: LinkAnswer, form: FormData): Promise<LinkAnswer> {
  let made: MadeLink | null = null;
  const result = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const r = await makeLink({ id, minutes: Number(str(form, "minutes")), kind: str(form, "kind"), forWhom: str(form, "forWhom") }, user);
    if (!r.ok) return r.result;
    made = { id, path: `/add/${r.token}${(await getLocale()) === "ml" ? "?l=ml" : ""}`, until: r.expiresAt.toISOString() };
    return { ok: true as const };
  });
  if (result.ok) revalidatePath("/programmes/link");
  return { result, made };
}

export async function endOrganiserLink(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => endLink(str(form, "id"), await authorize()));
  if (result.ok) revalidatePath("/programmes/link");
  return result;
}
