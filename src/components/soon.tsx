import type { ReactNode } from "react";
import { BackLink, Empty, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";

/** A page that is not built yet: its header and one quiet line. Replaced phase by phase. */
export async function Soon({ title, back, small, leading, trailing }: { title: string; back?: string; small?: ReactNode; leading?: ReactNode; trailing?: ReactNode }) {
  const t = await getDictionary();
  return (
    <>
      <PageHeader title={title} small={small} leading={back ? <BackLink href={back} label={t.common.back} /> : leading} trailing={trailing} />
      <PageBody>
        <Empty>{t.common.being_built}</Empty>
      </PageBody>
    </>
  );
}
