import type { Metadata } from "next";
import { Bot, Building2, Mail, Map as MapIcon, Plane, ShieldCheck, TrainFront } from "lucide-react";
import { Alert, Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { SYSTEM_ADMINS, requireUser } from "@/lib/authz";
import { settingsKey } from "@/lib/secret-box";
import { SETTING_SECTIONS } from "@/lib/system-settings-defs";
import { formatDateTime } from "@/lib/time";
import { getSettingViews } from "@/server/system-settings";
import { SettingsSectionForm, TelegramCheckForm } from "./system-forms";

export const metadata: Metadata = { title: "System configuration" };

const ICONS: Record<string, React.ReactNode> = {
  general: <Building2 />,
  security: <ShieldCheck />,
  email: <Mail />,
  telegram: <Bot />,
  maps: <MapIcon />,
  train: <TrainFront />,
  flight: <Plane />,
};

function keyReady() {
  try {
    settingsKey();
    return true;
  } catch {
    return false;
  }
}

export default async function SystemSettingsPage() {
  await requireUser(SYSTEM_ADMINS);
  const views = await getSettingViews();
  const saved = Object.fromEntries(
    Object.entries(views).map(([k, v]) => [k, { ...v, updatedLabel: v.updatedAt ? `on ${formatDateTime(new Date(v.updatedAt))}${v.updatedBy ? ` by ${v.updatedBy}` : ""}` : undefined }]),
  );
  return (
    <>
      <PageHeader title="System configuration" description="Global Administrator only. Every change is recorded in the audit log (names of fields, never their values)." back={{ href: "/settings", label: "Settings" }} />
      {!keyReady() && (
        <div className="mb-5">
          <Alert tone="danger" title="Encryption key missing">
            Set SETTINGS_ENCRYPTION_KEY on the server before saving any token or API key.
          </Alert>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        {SETTING_SECTIONS.map((section) => {
          const configured = section.fields.some((f) => views[f.key]?.set);
          const badge = section.id === "security" ? (configured ? <Badge tone="success">Required</Badge> : <Badge>Optional</Badge>) : configured ? <Badge tone="success">Saved</Badge> : <Badge>Not set</Badge>;
          return (
            <Card key={section.id}>
              <CardHeader title={section.title} description={section.description} icon={ICONS[section.id]} action={badge} />
              <CardBody className="space-y-4">
                <p className="rounded-lg bg-canvas px-3 py-2 text-sm text-ink-soft">{section.status}</p>
                <SettingsSectionForm section={section} saved={saved} />
                {section.id === "telegram" && views["telegram.botToken"]?.set && (
                  <div className="border-t border-line pt-4">
                    <TelegramCheckForm />
                  </div>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>
    </>
  );
}
