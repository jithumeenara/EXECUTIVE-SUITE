import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { seesProgramme } from "@/server/programme-privacy";
import { parseISTDateTime, toInputDateTime } from "@/lib/time";
import { listVisibleExecutives } from "@/server/executives";
import { venueOptions } from "@/server/options";
import { mapsReady } from "@/server/google-maps";
import { getDictionary } from "@/i18n/server";
import { ProgrammeForm } from "../../programme-form";
import { isProtected } from "@/lib/change-requests";
import { isScheduleApprover } from "@/server/change-requests";
import { contactsFor } from "@/server/programme-contacts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).programmeForm.editTitle };
}

/** A time offered by the day's "ways to fix" (?start=…&end=…): used only to fill the form, never saved by itself. */
function suggested(v: string | string[] | undefined): string | null {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && parseISTDateTime(v) ? v : null;
}

export default async function EditProgrammePage({ params, searchParams }: PageProps<"/programmes/[id]/edit">) {
  const user = await requireUser(MANAGERS);
  const { id } = await params;
  const t = (await getDictionary()).programmeForm;
  const p = await prisma.programme.findUnique({ where: { id } }).catch(() => null);
  const visible = await visibleExecutiveIds(user);
  if (!p || (visible && !visible.includes(p.executiveId))) notFound();
  if (!(await seesProgramme(user, p.id))) notFound();
  const [executives, venues, google] = await Promise.all([listVisibleExecutives(user, { includeInactive: true }), venueOptions(), mapsReady()]);
  const contacts = (await contactsFor([p.id])).get(p.id) ?? [];
  const approvalNeeded = isProtected(p.status) && !(await isScheduleApprover(user, p.executiveId));
  const sp = await searchParams;
  const [start, end] = [suggested(sp.start), suggested(sp.end)];
  const offered = start !== null && end !== null && start < end;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.editTitle} description={offered ? t.suggested : t.editDesc} back={{ href: `/programmes/${p.id}`, label: p.title }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <ProgrammeForm
            cancelHref={`/programmes/${p.id}`}
            approvalNeeded={approvalNeeded}
            executives={executives.map((e) => ({ value: e.id, label: e.name }))}
            venues={venues}
            google={google}
            values={{
              id: p.id,
              version: p.version,
              executiveId: p.executiveId,
              title: p.title,
              venueId: p.venueId ?? "",
              officialStart: offered ? start : toInputDateTime(p.officialStart),
              officialEnd: offered ? end : toInputDateTime(p.officialEnd),
              status: p.status,
              kind: p.kind,
              contacts: contacts.map((c) => ({ name: c.name, role: c.role ?? "", phone: c.phone ?? "", ...(c.phoneUnreadable ? { keepId: c.id } : {}) })),
              description: p.description ?? "",
              notes: p.notes ?? "",
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
