import type { Metadata } from "next";
import { Suspense } from "react";
import { Activity, BellRing, Bot, Building2, Car, IdCard, Mail, Map as MapIcon, Plane, ShieldCheck, TrainFront } from "lucide-react";
import { Alert, Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { SYSTEM_ADMINS, requireUser } from "@/lib/authz";
import { settingsKey } from "@/lib/secret-box";
import { sectionsIn } from "@/lib/system-settings-ml";
import { formatTime } from "@/lib/time";
import { shortDate } from "@/i18n/dates";
import { fmt } from "@/i18n";
import { getSettingViews } from "@/server/system-settings";
import { mapsReady, mapsUsage } from "@/server/google-maps";
import { workerStatus } from "@/server/worker-status";
import { agoText } from "@/lib/worker-status";
import { MapsCheckForm, SettingsSectionForm, TelegramCheckForm } from "./system-forms";
import { ServerHealth } from "@/components/server-health";
import { StaffCategories } from "./categories-form";
import { prisma } from "@/lib/db";
import { getDictionary, getLocale } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).system.title };
}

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
const GROUPS: { title: "org" | "messages" | "travel" | "later"; ids: string[] }[] = [
  { title: "org", ids: ["general", "security"] },
  { title: "messages", ids: ["email", "telegram", "reminders"] },
  { title: "travel", ids: ["travel", "maps"] },
  { title: "later", ids: ["train", "flight"] },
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
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const k = t.staffCategories;
  const s = t.system;
  const sections = sectionsIn(locale);
  const when = (d: Date) => `${shortDate(d, locale)}, ${formatTime(d)}`;
  const [views, worker, usage, ready, categories] = await Promise.all([
    getSettingViews(),
    workerStatus(),
    mapsUsage(),
    mapsReady(),
    prisma.staffCategory.findMany({ orderBy: [{ drives: "desc" }, { name: "asc" }], include: { _count: { select: { drivers: true, profiles: true } } } }),
  ]);
  const now = worker.now;
  const saved = Object.fromEntries(
    Object.entries(views).map(([k, v]) => [k, { ...v, updatedLabel: v.updatedAt ? `${fmt(s.form.savedOn, { when: when(new Date(v.updatedAt)) })}${v.updatedBy ? fmt(s.form.savedBy, { name: v.updatedBy }) : ""}` : undefined }]),
  );
  const mapsOff = views["maps.enabled"]?.value === "off";
  // Use against the free amount: shown while Google is in use, and when switched off with keys saved.
  const maps = ready || views["maps.apiKey"]?.set ? usage : null;
  const byId = new Map(sections.map((sec) => [sec.id, sec]));
  // Any section not placed in a group still shows, at the end.
  const placed = new Set(GROUPS.flatMap((g) => g.ids));
  const groups = [...GROUPS.map((g) => ({ ...g, title: s.groups[g.title] })), { title: s.groups.other, ids: sections.map((sec) => sec.id).filter((id) => !placed.has(id)) }]
    .map((g) => ({ title: g.title, sections: g.ids.flatMap((id) => byId.get(id) ?? []) }))
    .filter((g) => g.sections.length > 0);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={s.title} description={s.desc} back={{ href: "/settings", label: s.back }} />
      {!keyReady() && (
        <div className="mb-5">
          <Alert tone="danger" title={s.keyMissing}>
            {s.keyMissingText}
          </Alert>
        </div>
      )}
      <nav aria-label={s.sectionsNav} className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-2 pb-1 sm:flex-wrap">
          {[{ id: "worker", title: s.worker.nav }, { id: "health", title: t.health.title }, { id: "staff-categories", title: k.title }, ...groups.flatMap((g) => g.sections)].map((sec) => (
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
          title={s.worker.title}
          description={s.worker.desc}
          icon={<Activity />}
          action={worker.state === "running" ? <Badge tone="success">{s.worker.running}</Badge> : <Badge tone="danger">{worker.state === "never" ? s.worker.never : s.worker.stopped}</Badge>}
        />
        <CardBody>
          {worker.state === "running" && worker.beatAt ? (
            <p className="text-sm">
              {fmt(s.worker.lastSeen, { ago: agoText(worker.beatAt, now, s.ago) })}
              {worker.startedAt ? fmt(s.worker.since, { when: when(worker.startedAt) }) : ""}.{worker.detail ? ` ${worker.detail}.` : ""}
            </p>
          ) : (
            <Alert tone="danger" title={worker.state === "never" ? s.worker.neverTitle : s.worker.stoppedTitle}>
              {worker.beatAt ? `${fmt(s.worker.lastSeen, { ago: agoText(worker.beatAt, now, s.ago) })}. ` : ""}
              {s.worker.paused}
            </Alert>
          )}
        </CardBody>
      </Card>
      <Suspense fallback={null}>
        <ServerHealth />
      </Suspense>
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
              login: { range: c.accessRange, travel: c.accessTravel, markTrips: c.accessMarkTrips, markProgrammes: c.accessMarkProgrammes, seeContacts: c.accessContacts, kind: c.accessWorksAsPa ? "pa" : "limited" },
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
                const keys = section.fields.some((f) => f.kind === "secret" && views[f.key]?.set);
                const badge =
                  section.id === "security" ? (
                    configured ? <Badge tone="success">{s.badge.required}</Badge> : <Badge>{s.badge.optional}</Badge>
                  ) : section.id === "maps" && mapsOff ? (
                    <Badge tone="warning">{s.badge.off}</Badge>
                  ) : (section.id === "maps" ? keys : configured) ? (
                    <Badge tone="success">{s.badge.saved}</Badge>
                  ) : (
                    <Badge>{s.badge.notSet}</Badge>
                  );
                return (
                  <Card key={section.id} id={`section-${section.id}`} className="scroll-mt-20">
                    <CardHeader title={section.title} description={section.description} icon={ICONS[section.id]} action={badge} />
                    <CardBody className="space-y-4">
                      <p className="rounded-lg bg-canvas px-3 py-2 text-sm text-ink-soft">{section.status}</p>
                      <SettingsSectionForm section={section} saved={saved} />
                      {section.id === "maps" && (
                        <div className="space-y-4 border-t border-line pt-4">
                          {mapsOff && <p className="text-sm text-muted">{s.maps.off}</p>}
                          {maps && (
                            <>
                              <p className="text-sm font-semibold">{s.maps.usage}</p>
                              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
                                {maps.map((m) => (
                                  <div key={m.call}>
                                    <dt className="text-muted">{s.maps[m.call]}</dt>
                                    <dd className="font-semibold tabular-nums">{fmt(s.maps.today, { used: m.today, limit: m.limit })}</dd>
                                    <dd className="text-xs tabular-nums text-muted">{fmt(s.maps.month, { used: m.month, free: m.free.toLocaleString("en-IN") })}</dd>
                                  </div>
                                ))}
                              </dl>
                              {ready && <MapsCheckForm />}
                            </>
                          )}
                          <details className="text-sm">
                            <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-brand-700">{s.maps.howTo}</summary>
                            <ol className="list-decimal space-y-1.5 pl-5 text-ink-soft">
                              {s.maps.steps.map((step) => (
                                <li key={step}>{step}</li>
                              ))}
                            </ol>
                          </details>
                        </div>
                      )}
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
