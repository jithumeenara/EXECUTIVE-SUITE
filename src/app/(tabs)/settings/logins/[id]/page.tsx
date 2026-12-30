import { notFound, redirect } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { RenameForm, SwitchLogin } from "../forms";
import { LoginPart } from "../login-part";
import "@/app/fund-settings.css";
import "@/app/system.css";

// A login that belongs to nobody in the people's list (Global Admin only), such as one made before
// the two lists became one. Somebody in the list has all of this on their own page.
export default signedIn(async function LoginPage({ params, user }: PageProps<"/settings/logins/[id]"> & { user: { id: string } }) {
  const { id } = await params;
  const p = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, username: true, role: true, active: true, alertLabel: true, untilDay: true, addsPeople: true, addsLogins: true, addsMember: true, twoFactorEnabled: true, deletedAt: true, person: { select: { id: true } } } });
  // The Global Admin's own login is changed under Settings → Change password.
  if (!p || p.deletedAt || p.role === "superadmin" || p.id === user.id) notFound();
  if (p.alertLabel === "executive") redirect("/settings/member");
  if (p.person) redirect(`/settings/people/${p.person.id}`);
  const t = await getDictionary();
  const w = t.logins;
  return (
    <>
      <PageHeader title={p.name} small={p.username ?? ""} leading={<BackLink href="/settings/people" label={t.common.back} />} />
      <PageBody>
        {p.active ? null : <p className="tag tag-off people-off">{w.off}</p>}
        <RenameForm id={p.id} name={p.name} />
        <LoginPart login={p} back />
        <SectionTitle>{p.active ? w.switchOff : w.switchOn}</SectionTitle>
        <Note>{w.offNote}</Note>
        <div className="people-switch">
          <SwitchLogin id={p.id} active={p.active} />
        </div>
      </PageBody>
    </>
  );
}, "accounts");
