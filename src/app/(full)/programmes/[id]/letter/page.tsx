import { io } from "next/cache";
import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { getDictionary } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { LetterView } from "./letter-view";

/** A programme's letter or file full screen, with zoom and Download (cal "view"). ?f picks the file. */
export default signedIn(async function LetterPage({ params, searchParams }: PageProps<"/programmes/[id]/letter">) {
  await io();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const want = typeof sp.f === "string" && isUuid(sp.f) ? sp.f : null;
  const p = await prisma.programme.findUnique({
    where: { id },
    select: { id: true, title: true, files: { select: { id: true, contentType: true, fileName: true }, orderBy: { createdAt: "asc" } } },
  });
  if (!p) notFound();
  const file = want ? p.files.find((f) => f.id === want) : (p.files.find((f) => f.contentType.startsWith("image/")) ?? p.files[0]);
  if (!file) notFound();
  const t = await getDictionary();
  const pdf = file.contentType === "application/pdf";
  return (
    <LetterView
      back={`/programmes/${p.id}`}
      src={`/api/files/${file.id}`}
      download={pdf ? `/api/files/${file.id}` : `/api/files/${file.id}?download=1`}
      pdf={pdf}
      alt={fmt(t.prog.letterPicture, { title: p.title })}
    />
  );
});
