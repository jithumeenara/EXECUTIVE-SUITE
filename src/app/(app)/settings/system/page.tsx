import type { Metadata } from "next";
import { Activity, BellRing, Bot, Building2, Car, IdCard, Mail, Map as MapIcon, Plane, ShieldCheck, TrainFront } from "lucide-react";
import { Alert, Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { SYSTEM_ADMINS, requireUser } from "@/lib/authz";
import { settingsKey } from "@/lib/secret-box";
import { SETTING_SECTIONS } from "@/lib/system-settings-defs";
import { formatDateTime } from "@/lib/time";
import { getSettingViews } from "@/server/system-settings";
import { workerStatus } from "@/server/worker-status";
import { agoText } from "@/lib/worker-status";
import { SettingsSectionForm, TelegramCheckForm } from "./system-forms";
import { StaffCategories } from "./categories-form";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/i18n/server";

export const metadata: Metadata = { title: "System configuration" };

const ICONS: Record<string, React.ReactNode> = {
  general: <Building2 />,
  security: <ShieldCheck />,
  travel: <Car />,
  reminders: <BellRing />,
  email: <Mail />,
  telegram: <Bot />,
  maps: <MapIcon />,
  train: <TrainFront />,
  flight: <Plane />,
};

/** The sections in the order an administrator sets them up, grouped by purpose. */
const GROUPS: { title: string; ids: string[] }[] = [
  { title: "Organisation and security", ids: ["general", "security"] },
  { title: "Messages and alerts", ids: ["email", "telegram", "reminders"] },
  { title: "Travel", ids: ["travel"] },
  { title: "Integrations (not in the basic version)", ids: ["maps", "train", "flight"] },
];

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
  const k = (await getDictionary()).staffCategories;
  const [views, worker, categories] = await Promise.all([
    getSettingViews(),
    workerStatus(),
    prisma.staffCategory.findMany({ orderBy: [{ drives: "desc" }, { name: "asc" }], include: { _count: { select: { drivers: true, profiles: true } } } }),
  ]);
  const now = worker.now;
  const saved = Object.fromEntries(
    Object.entries(views).map(([k, v]) => [k, { ...v, updatedLabel: v.updatedAt ? `on ${formatDateTime(new Date(v.updatedAt))}${v.updatedBy ? ` by ${v.updatedBy}` : ""}` : undefined }]),
  );
  const byId = new Map(SETTING_SECTIONS.map((sec) => [sec.id, sec]));
  // Any section not placed in a group still shows, at the end.
  const placed = new Set(GROUPS.flatMap((g) => g.ids));
  const groups = [...GROUPS, { title: "Other", ids: SETTING_SECTIONS.map((sec) => sec.id).filter((id) => !placed.has(id)) }]
    .map((g) => ({ title: g.title, sections: g.ids.flatMap((id) => byId.get(id) ?? []) }))
    .filter((g) => g.sections.length > 0);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="System configuration" description="Global Administrator only. Every change is recorded in the audit log (names of fields, never their values)." back={{ href: "/settings", label: "Settings" }} />
      {!keyReady() && (
        <div className="mb-5">
          <Alert tone="danger" title="Encryption key missing">
            Set SETTINGS_ENCRYPTION_KEY on the server before saving any token or API key.
          </Alert>
        </div>
      )}
      <nav aria-label="Sections on this page" className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-2 pb-1 sm:flex-wrap">
          {[{ id: "worker", title: "Worker" }, { id: "staff-categories", title: k.title }, ...groups.flatMap((g) => g.sections)].map((sec) => (
            <li key={sec.id} className="shrink-0">
              <a href={`#section-${sec.id}`} className="inline-flex h-9 items-center rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-ink-soft hover:border-brand-600 hover:text-brand-700">
                {sec.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <Card className="mb-8 scroll-mt-20" id="section-worker">
        <CardHeader
          title="Background worker"
          description="Sends reminders, forwards alerts to Telegram and answers the bot. Run it next to the web app: npm run worker."
          icon={<Activity />}
          action={worker.state === "running" ? <Badge tone="success">Running</Badge> : <Badge tone="danger">{worker.state === "never" ? "Never started" : "Stopped"}</Badge>}
        />
        <CardBody>
          {worker.state === "running" && worker.beatAt ? (
            <p className="text-sm">
              Last seen {agoText(worker.beatAt, now)}
              {worker.startedAt ? `, running since ${formatDateTime(worker.startedAt)}` : ""}.{worker.detail ? ` ${worker.detail}.` : ""}
            </p>
          ) : (
            <Alert tone="danger" title={worker.state === "never" ? "The worker has never run" : "The worker is not running"}>
              {worker.beatAt ? `Last seen ${agoText(worker.beatAt, now)}. ` : ""}Reminders, Telegram alerts and the bot are paused until it runs again. Start it on the server with npm run worker (or restart its service).
            </Alert>
          )}
        </CardBody>
      </Card>
      <Card className="mb-8 scroll-mt-20" id="section-staff-categories">
        <CardHeader title={k.title} description={k.desc} icon={<IdCard />} action={<Badge>{categories.length}</Badge>} />
        <CardBody>
          <StaffCategories
            rows={categories.map((c) => ({
              id: c.id,
              name: c.name,
              nameMl: c.nameMl,
              licenceLabel: c.licenceLabel,
              licenceLabelMl: c.licenceLabelMl,
              drives: c.drives,
              people: c._count.drivers + c._count.profiles,
              login: { range: c.accessRange, travel: c.accessTravel, markTrips: c.accessMarkTrips, markProgrammes: c.accessMarkProgrammes, seeContacts: c.accessContacts, worksAsPa: c.accessWorksAsPa },
            }))}
          />
        </CardBody>
      </Card>
      <div className="space-y-8">
        {groups.map((group) => (
          <div key={group.title}>
            <p className="mb-3 px-1 text-xs font-semibold uppercase tracking-wider text-muted">{group.title}</p>
            <div className="space-y-5">
              {group.sections.map((section) => {
                const configured = section.fields.some((f) => views[f.key]?.set);
                const badge = section.id === "security" ? (configured ? <Badge tone="success">Required</Badge> : <Badge>Optional</Badge>) : configured ? <Badge tone="success">Saved</Badge> : <Badge>Not set</Badge>;
                return (
                  <Card key={section.id} id={`section-${section.id}`} className="scroll-mt-20">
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
          </div>
        ))}
      </div>
    </div>
  );
}
