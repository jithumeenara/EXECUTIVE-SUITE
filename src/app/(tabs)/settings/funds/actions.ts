"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { guarded } from "@/server/guarded";
import { saveCategoryStages } from "@/server/work-setup";
import { addElection, moveCategory, removeCategory, removeElection, removeFund, saveCategory, saveEarlier, saveFund, switchFund } from "@/server/fund-settings";

// Settings → Funds, categories, money spent before the app, election period: every office login
// (authorize() with no power). Every input is checked again in src/server/fund-settings.ts.

const Uuid = z.string().uuid();
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};
const okId = (v: string) => Uuid.safeParse(v).success;
const after = (r: ActionResult) => {
  if (r.ok) revalidatePath("/", "layout");
  return r;
};

export async function submitFund(_: ActionState, form: FormData): Promise<ActionResult> {
  let newId: string | undefined;
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (id && !okId(id)) return refuse("invalid");
    const years: Record<number, unknown> = {};
    for (const [k, v] of form.entries()) {
      const m = /^y(\d{4})$/.exec(k);
      if (m && typeof v === "string") years[Number(m[1])] = v;
    }
    const out = await saveFund(user, {
      id: id || undefined,
      version: str(form, "version"),
      name: str(form, "name"),
      span: str(form, "span"),
      years,
      termLimit: str(form, "termLimit"),
      carryForward: form.get("carryForward") === "1",
      overTakesNext: form.get("overTakesNext") === "1",
      opening: str(form, "opening"),
      note: str(form, "note"),
    });
    newId = out.id;
    return after(out.r);
  });
  if (r.ok && !str(form, "id") && newId) redirect(`/settings/funds/${newId}`);
  return r;
}

export async function toggleFund(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const on = str(form, "on");
    if (!okId(id) || (on !== "1" && on !== "0")) return refuse("invalid");
    return after(await switchFund(user, id, on === "1"));
  });
}

export async function deleteFund(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (!okId(id)) return refuse("invalid");
    return after(await removeFund(user, id, str(form, "version")));
  });
  if (r.ok) redirect("/settings/funds");
  return r;
}

export async function submitEarlier(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const fundId = str(form, "fundId");
    if (!okId(fundId)) return refuse("invalid");
    const categories: Record<string, { all: unknown; thisYear: unknown; withinDates: unknown }> = {};
    for (const id of form.getAll("cat")) {
      if (typeof id !== "string" || !okId(id)) return refuse("invalid");
      categories[id] = { all: str(form, `c-all-${id}`), thisYear: str(form, `c-year-${id}`), withinDates: str(form, `c-within-${id}`) };
    }
    return after(
      await saveEarlier(user, {
        fundId,
        version: str(form, "version"),
        span: str(form, "span"),
        mode: str(form, "mode"),
        totalAll: str(form, "totalAll"),
        totalThisYear: str(form, "totalThisYear"),
        unknownAll: str(form, "unknownAll"),
        unknownThisYear: str(form, "unknownThisYear"),
        categories,
      }),
    );
  });
}

export async function submitCategory(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const fundId = str(form, "fundId");
    if ((id && !okId(id)) || !okId(fundId)) return refuse("invalid");
    return after(await saveCategory(user, { id: id || undefined, fundId, version: str(form, "version"), name: str(form, "name"), amount: str(form, "amount"), period: str(form, "period"), from: str(form, "from"), to: str(form, "to") }));
  });
  if (r.ok && str(form, "id")) redirect(`/settings/funds/${str(form, "fundId")}/categories`);
  return r;
}

export async function deleteCategory(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (!okId(id) || !okId(str(form, "fundId"))) return refuse("invalid");
    return after(await removeCategory(user, id));
  });
  if (r.ok) redirect(`/settings/funds/${str(form, "fundId")}/categories`);
  return r;
}

export async function orderCategory(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const dir = str(form, "dir");
    const swapWith = str(form, "with");
    if (!okId(id) || (dir !== "up" && dir !== "down") || (swapWith !== "" && !okId(swapWith))) return refuse("invalid");
    return after(await moveCategory(user, id, dir, swapWith));
  });
}

export async function submitElection(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    return after(await addElection(user, str(form, "from"), str(form, "to")));
  });
}

export async function deleteElection(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (!okId(id)) return refuse("invalid");
    return after(await removeElection(user, id));
  });
}

export async function submitCategoryStages(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const mode = str(form, "mode");
    const ids = form.getAll("stage");
    if (!okId(id) || !okId(str(form, "fundId")) || (mode !== "usual" && mode !== "own") || ids.length > 60) return refuse("invalid");
    const list: string[] = [];
    for (const v of ids) {
      if (typeof v !== "string" || !okId(v)) return refuse("invalid");
      list.push(v);
    }
    return after(await saveCategoryStages(user, id, str(form, "version"), mode, mode === "own" ? list : []));
  });
  if (r.ok) redirect(`/settings/funds/${str(form, "fundId")}/categories/${str(form, "id")}`);
  return r;
}
