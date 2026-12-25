import { io } from "next/cache";
import { notFound } from "next/navigation";
import { ItemHistory } from "@/components/item-history";
import { signedIn } from "@/components/page-boundary";
import type { CurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";

/** Every change of one work, for every office login (REBUILD.md 2). */
export default signedIn(async function WorkHistoryPage({ params, searchParams, user }: PageProps<"/fund/work/[id]/history"> & { user: CurrentUser }) {
  await io();
  const [{ id }, { before }] = await Promise.all([params, searchParams]);
  const work = isUuid(id) ? await prisma.work.findUnique({ where: { id }, select: { name: true, removedAt: true } }) : null;
  if (!work || work.removedAt) notFound();
  return <ItemHistory type="work" id={id} title={work.name} back={`/fund/work/${id}`} before={before} user={user} />;
});
