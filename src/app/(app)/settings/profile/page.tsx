import type { Metadata } from "next";
import { UserRound } from "lucide-react";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/authz";
import { loginLabel } from "@/lib/login-name";
import { NO_CONTACT, staffContacts } from "@/server/staff";
import { ProfileForm } from "../profile-form";
import { StaffPhotoForm } from "../staff-photo-form";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).account.profile.title };
}

export default async function ProfileSettingsPage() {
  const [user, dict] = await Promise.all([requireUser(), getDictionary()]);
  const t = dict.account;
  const contact = (await staffContacts([user.id])).get(user.id) ?? NO_CONTACT;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.profile.title} description={`${loginLabel(user.email)} · ${dict.roles[user.role]}`} back={{ href: "/settings", label: t.back }} />
      <Card>
        <CardHeader title={t.profile.detailsTitle} icon={<UserRound />} description={t.profile.detailsDesc} />
        <CardBody>
          <div className="space-y-6">
            <StaffPhotoForm userId={user.id} name={user.name} photoVersion={contact.photoVersion} own />
            <ProfileForm name={user.name} email={loginLabel(user.email)} phone={contact.phone ?? ""} />
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
