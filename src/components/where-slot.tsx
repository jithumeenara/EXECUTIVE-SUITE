import { io } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { getLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { getMember, isMemberLogin, memberPhotoUrl } from "@/server/member";
import { whereNow } from "@/server/where";
import { MeMenu } from "./me-menu";
import { WhereNow } from "./where-now";

/** The end of the page header: the "where now" picture, and beside it the person signed in. Nothing before sign-in. */
export function WhereSlot() {
  return (
    <>
      <Suspense fallback={<span className="where-now" aria-hidden="true" />}>
        <Slot />
      </Suspense>
      <Suspense fallback={<span className="me-btn" aria-hidden="true" />}>
        <Me />
      </Suspense>
    </>
  );
}

async function Me() {
  const user = await getCurrentUser();
  if (!user) return null;
  if (await isMemberLogin(user.id)) return <MeMenu member name={user.name} photo={memberPhotoUrl(await getMember())} />;
  const p = await prisma.user.findUnique({ where: { id: user.id }, select: { photoKey: true, photoAt: true } });
  return <MeMenu member={false} name={user.name} photo={p?.photoKey ? `/api/my-photo?v=${p.photoAt?.getTime() ?? 0}` : null} />;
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
