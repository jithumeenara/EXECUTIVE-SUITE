import { notFound } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { LabelPicker, PasswordForm, RenameForm, SwitchLogin } from "../forms";

// One login (Global Admin only): name, switch off / on, a new password. Never deleted.
export default signedIn(async function LoginPage({ params, user }: PageProps<"/settings/logins/[id]"> & { user: { id: string } }) {
  const { id } = await params;
  const p = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, username: true, role: true, active: true, alertLabel: true } });
  // The Global Admin's own login is changed under Settings → Change password.
  if (!p || p.role === "superadmin" || p.id === user.id) notFound();
  const t = await getDictionary();
  const w = t.logins;
  return (
    <>
      <PageHeader title={p.name} small={p.username ?? ""} leading={<BackLink href="/settings/logins" label={t.common.back} />} />
      <PageBody>
        {p.active ? null : <p className="tag tag-off" style={{ marginLeft: 0 }}>{w.off}</p>}
        <RenameForm id={p.id} name={p.name} />
        <SectionTitle>{w.label}</SectionTitle>
        <Note>{w.labelNote}</Note>
        <LabelPicker id={p.id} label={p.alertLabel} />
        <SectionTitle>{w.newPassword}</SectionTitle>
        <PasswordForm id={p.id} />
        <SectionTitle>{p.active ? w.switchOff : w.switchOn}</SectionTitle>
        <Note>{w.offNote}</Note>
        <div className="mt-[12px] form-card">
          <SwitchLogin id={p.id} active={p.active} />
        </div>
      </PageBody>
    </>
  );
}, "accounts");
