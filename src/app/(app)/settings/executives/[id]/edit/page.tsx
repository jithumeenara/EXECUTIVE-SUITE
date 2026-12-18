import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Alert, Card, CardBody, CardHeader, Detail, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { ExecutiveForm, PaAssignmentForm } from "../../executive-form";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).executives.editTitle };
}

export default async function EditExecutivePage({ params }: PageProps<"/settings/executives/[id]/edit">) {
  const [me, dict] = await Promise.all([requireUser(MANAGERS), getDictionary()]);
  const t = dict.executives;
  const managesPas = USER_MANAGERS.includes(me.role);
  if (!managesPas && !me.canEditExecutives) redirect("/?denied=1");
  const { id } = await params;
  const visible = await visibleExecutiveIds(me);
  if (visible !== null && !visible.includes(id)) notFound();
  const e = await prisma.executive.findUnique({ where: { id }, include: { user: { select: { name: true, email: true } } } }).catch(() => null);
  if (!e) notFound();
  const [accounts, pas, assigned] = await Promise.all([
    // Only account managers choose the login, so only they see the list of executive accounts.
    managesPas
      ? prisma.user.findMany({
          where: { role: "executive", deletedAt: null, OR: [{ executiveProfile: null }, { executiveProfile: { id: e.id } }] },
          orderBy: { name: "asc" },
          select: { id: true, name: true, email: true },
        })
      : Promise.resolve(null),
    prisma.user.findMany({ where: { role: "pa", OR: [{ banned: false }, { banned: null }] }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } }),
    prisma.executiveAssignment.findMany({ where: { executiveId: e.id } }),
  ]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={me.canEditExecutives ? t.editTitle : e.name} back={{ href: "/settings/executives", label: t.title }} />
      {!me.canEditExecutives ? (
        <Card>
          <CardHeader title={t.details} />
          <CardBody>
            <dl>
              <Detail label={t.name}>{e.name}</Detail>
              <Detail label={t.designation}>{e.designation}</Detail>
              <Detail label={t.linkedLogin}>{e.user ? `${e.user.name} (${e.user.email})` : null}</Detail>
              <Detail label={t.travelBuffer}>{fmt(t.minutes, { min: e.defaultBufferMinutes })}</Detail>
              <Detail label={t.status}>{e.active ? t.active : t.inactive}</Detail>
            </dl>
            <div className="mt-3">
              <Alert tone="info">{t.onlyAllowed}</Alert>
            </div>
          </CardBody>
        </Card>
      ) : (
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <ExecutiveForm
            accounts={accounts?.map((a) => ({ value: a.id, label: `${a.name} (${a.email})` })) ?? null}
            linkedLogin={e.user?.name ?? null}
            values={{
              id: e.id,
              name: e.name,
              designation: e.designation ?? "",
              phone: e.phone ?? "",
              userId: e.userId ?? "",
              defaultBufferMinutes: String(e.defaultBufferMinutes),
              active: e.active,
            }}
          />
        </CardBody>
      </Card>
      )}
      {managesPas && (
      <Card className="mt-4">
        <CardHeader title={t.pas} description={t.pasDesc} />
        <CardBody>
          <PaAssignmentForm
            executiveId={e.id}
            pas={pas.map((p) => ({ value: p.id, label: `${p.name} (${p.email})` }))}
            primary={assigned.find((a) => a.role === "PRIMARY")?.userId ?? ""}
            backups={assigned.filter((a) => a.role === "BACKUP").map((a) => a.userId)}
          />
        </CardBody>
      </Card>
      )}
    </div>
  );
}
