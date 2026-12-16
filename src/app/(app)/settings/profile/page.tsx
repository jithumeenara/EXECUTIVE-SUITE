import type { Metadata } from "next";
import { UserRound } from "lucide-react";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/authz";
import { loginLabel } from "@/lib/login-name";
import { ROLE_LABELS } from "@/lib/permissions";
import { NO_CONTACT, staffContacts } from "@/server/staff";
import { ProfileForm } from "../profile-form";
import { StaffPhotoForm } from "../staff-photo-form";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfileSettingsPage() {
  const user = await requireUser();
  const contact = (await staffContacts([user.id])).get(user.id) ?? NO_CONTACT;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Profile" description={`${loginLabel(user.email)} · ${ROLE_LABELS[user.role]}`} back={{ href: "/settings", label: "Settings" }} />
      <Card>
        <CardHeader title="Your details" icon={<UserRound />} description="Your photo and phone help the people you work with recognise and reach you." />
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
