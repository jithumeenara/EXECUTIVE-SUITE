import { io } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { getLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/authz";
import { whereNow } from "@/server/where";
import { WhereNow } from "./where-now";

/** The "where now" picture of the page header. Nothing before sign-in or before the first setup. */
export function WhereSlot() {
  return (
    <Suspense fallback={<span className="where-now" aria-hidden="true" />}>
      <Slot />
    </Suspense>
  );
}

async function Slot() {
  if (!(await getCurrentUser())) return null;
  await io();
  const locale = await getLocale();
  // The picture is an extra: when it cannot be worked out, the page itself still opens.
  const where = await whereNow(locale).catch((err: unknown) => {
    unstable_rethrow(err);
    console.error("Where now:", err instanceof Error ? err.message : err);
    return null;
  });
  return where ? <WhereNow where={where} /> : null;
}
