import { io } from "next/cache";
import { notFound } from "next/navigation";
import { ItemHistory } from "@/components/item-history";
import { signedIn } from "@/components/page-boundary";
import type { CurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { maySee } from "@/server/private";

/** Every change of one programme, for every office login (REBUILD.md 2). */
export default signedIn(async function ProgrammeHistoryPage({ params, searchParams, user }: PageProps<"/programmes/[id]/history"> & { user: CurrentUser }) {
  await io();
  const [{ id }, { before }] = await Promise.all([params, searchParams]);
  const p = isUuid(id) ? await prisma.programme.findUnique({ where: { id }, select: { id: true, kind: true, title: true } }) : null;
  if (!p || !(await maySee(user, p))) notFound();
  return <ItemHistory type="programme" id={id} title={p.title} back={`/programmes/${id}`} before={before} user={user} />;
});
