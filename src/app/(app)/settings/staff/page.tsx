// Settings → Staff (Global Administrator and Admin / Lead PA): everyone who works with the executive
// in one list: office staff (with or without a login) and drivers (personal first, then relief).
// A row shows only what is there (category, relief, licence date, a Telegram mark when linked);
// the whole row opens the person, the round buttons call. The category list itself is kept in
// System configuration.
import type { Metadata } from "next";
import Link from "next/link";
import { Send } from "lucide-react";
import { CallIcon, WhatsAppLogo } from "@/components/call-buttons";
import { PageHeader, cn } from "@/components/ui";
import { Avatar } from "@/components/avatar";
import { requireUser } from "@/lib/authz";
import { seesGlobalAdmin } from "@/lib/hidden-admin";
import { prisma } from "@/lib/db";
import { USER_MANAGERS } from "@/lib/permissions";
import { loginOver } from "@/lib/staff-access";
import { FIELD, openField } from "@/lib/field-crypto";
import { telHref, whatsAppHref } from "@/lib/programme-contacts";
import { todayKey, parseDateKey } from "@/lib/time";
import { staffContacts } from "@/server/staff";
import { CATEGORY_SELECT, categoryView } from "@/server/staff-categories";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries/en";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).staff.title };
}

const OFFICE_ROLES = ["superadmin", "admin", "pa"];
const DAY = 86_400_000;

export default async function StaffPage({ searchParams }: PageProps<"/settings/staff">) {
  const [user, t, locale] = await Promise.all([requireUser(USER_MANAGERS), getDictionary(), getLocale()]);
  const s = t.staff;
  const showFormer = (await searchParams).former === "1";
  const [people, noLogin] = await Promise.all([
    prisma.user.findMany({
      // A staff member with a login (also one who works as a PA) is listed once, as staff below.
      where: { deletedAt: null, role: { in: OFFICE_ROLES.filter((r) => r !== "superadmin" || seesGlobalAdmin(user.role)) }, staffMember: null },
      select: {
        id: true,
        name: true,
        role: true,
        banned: true,
        telegramLink: { select: { id: true } },
        staffProfile: { select: { category: { select: CATEGORY_SELECT } } },
        paAssignments: { select: { role: true, executive: { select: { name: true } } } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.driver.findMany({
      orderBy: [{ kind: "asc" }, { name: "asc" }],
      select: { id: true, name: true, phoneSealed: true, licenceExpiry: true, isDriver: true, kind: true, active: true, telegramLink: { select: { id: true } }, category: { select: CATEGORY_SELECT }, user: { select: { role: true, banned: true, telegramLink: { select: { id: true } }, staffAccess: { select: { validUntil: true } } } } },
    }),
  ]);
  const contacts = await staffContacts(people.map((p) => p.id));
  /** "Login" (or "Works as a PA", "Blocked") for staff who can sign in. */
  const loginTag = (u: { role: string | null; banned: boolean | null; staffAccess: { validUntil: Date | null } | null } | null) => {
    if (!u) return null;
    const until = u.role === "staff" ? (u.staffAccess?.validUntil ?? null) : null;
    const over = loginOver(until, new Date());
    const l = t.staffLogin;
    return (
      <Tag key="login" tone={u.banned || over ? "danger" : undefined}>
        {u.banned ? t.users.blocked : u.role === "admin" ? l.summaryAdmin : u.role === "pa" ? l.summaryPa : until ? fmt(over ? l.endedOn : l.worksUntil, { date: shortDate(until, locale) }) : l.title}
      </Tag>
    );
  };
  const label = (c: Parameters<typeof categoryView>[0] | null | undefined) => (c ? categoryView(c, locale).label : null);
  const current = noLogin.filter((d) => d.active);
  const former = noLogin.filter((d) => !d.active);
  const drivers = current.filter((d) => d.isDriver);
  const helpers = current.filter((d) => !d.isDriver);
  const officeCount = people.length + helpers.length;
  const today = parseDateKey(todayKey())!;
  const count = (n: number) => (n === 1 ? s.countOne : fmt(s.count, { count: n }));
  type Cat = Parameters<typeof categoryView>[0] | null | undefined;
  // Several driving categories (e.g. Driver, Senior driver): drivers show theirs too.
  const drivingKinds = new Set(drivers.map((d) => d.category?.name ?? "")).size > 1;
  const licenceTag = (date: Date | null, c: Cat) => {
    if (!date) return null;
    const licence = (c && categoryView(c, locale).licence) || s.licence;
    const left = date.getTime() - today.getTime();
    const expired = left < 0;
    return (
      <Tag key="licence" tone={expired ? "danger" : left <= 30 * DAY ? "warning" : undefined}>
        {fmt(expired ? s.licenceExpired : s.licenceEnds, { licence, date: shortDate(date, locale) })}
      </Tag>
    );
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={s.title} description={s.desc} back={{ href: "/settings", label: t.settingsMenu.title }} add={{ href: "/settings/staff/new", label: s.addStaff }} />

      <div className="space-y-6">
        <Group title={s.people} count={count(officeCount)} id="staff-people">
          {officeCount === 0 ? (
            <Empty>{s.noPeople}</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {people.map((p) => {
                const c = contacts.get(p.id);
                const primary = p.paAssignments.filter((a) => a.role === "PRIMARY").map((a) => a.executive.name);
                const backup = p.paAssignments.filter((a) => a.role === "BACKUP").map((a) => a.executive.name);
                const detail = [primary.length ? fmt(s.primaryFor, { names: primary.join(", ") }) : null, backup.length ? fmt(s.backupFor, { names: backup.join(", ") }) : null].filter(Boolean).join(" · ");
                return (
                  <Row
                    key={p.id}
                    href={`/settings/users/${p.id}`}
                    avatar={<Avatar userId={p.id} name={p.name} photoVersion={c?.photoVersion} />}
                    name={p.name}
                    tags={[
                      <Tag key="what">{label(p.staffProfile?.category) ?? (t.roles[p.role as keyof typeof t.roles] ?? p.role)}</Tag>,
                      p.banned && (
                        <Tag key="blocked" tone="danger">
                          {t.users.blocked}
                        </Tag>
                      ),
                    ]}
                    telegram={Boolean(p.telegramLink)}
                    detail={detail}
                    phone={c?.phone ?? null}
                    s={s}
                  />
                );
              })}
              {helpers.map((h) => (
                <Row
                  key={h.id}
                  href={`/settings/staff/${h.id}`}
                  avatar={<Avatar userId={h.id} name={h.name} />}
                  name={h.name}
                  tags={[<Tag key="what">{label(h.category) ?? s.otherStaff}</Tag>, licenceTag(h.licenceExpiry, h.category), loginTag(h.user)]}
                  telegram={Boolean(h.telegramLink || h.user?.telegramLink)}
                  phone={openField(h.phoneSealed, FIELD.driverPhone)}
                  s={s}
                />
              ))}
            </ul>
          )}
        </Group>

        <Group title={s.drivers} count={count(drivers.length)} id="staff-drivers">
          {drivers.length === 0 ? (
            <Empty>{s.noDrivers}</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {drivers.map((d) => (
                <Row
                  key={d.id}
                  href={`/settings/staff/${d.id}`}
                  avatar={<Avatar userId={d.id} name={d.name} />}
                  name={d.name}
                  tags={[
                    drivingKinds && <Tag key="what">{label(d.category) ?? s.otherStaff}</Tag>,
                    d.kind === "RELIEF" && (
                      <Tag key="relief" tone="strong">
                        {s.reliefTag}
                      </Tag>
                    ),
                    licenceTag(d.licenceExpiry, d.category),
                    loginTag(d.user),
                  ]}
                  telegram={Boolean(d.telegramLink || d.user?.telegramLink)}
                  phone={openField(d.phoneSealed, FIELD.driverPhone)}
                  s={s}
                />
              ))}
            </ul>
          )}
        </Group>

        {former.length > 0 &&
          (showFormer ? (
            <Group
              title={s.former}
              count={count(former.length)}
              id="staff-former"
              after={
                <Link href="/settings/staff" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-muted underline-offset-2 hover:text-ink hover:underline">
                  {s.hideFormer}
                </Link>
              }
            >
              <ul className="divide-y divide-line">
                {former.map((f) => (
                  <Row key={f.id} href={`/settings/staff/${f.id}`} avatar={<Avatar userId={f.id} name={f.name} />} name={f.name} tags={[<Tag key="what">{label(f.category) ?? s.otherStaff}</Tag>]} telegram={false} phone={null} s={s} />
                ))}
              </ul>
            </Group>
          ) : (
            <Link href="/settings/staff?former=1" className="inline-flex min-h-11 items-center text-sm font-semibold text-muted underline-offset-2 hover:text-ink hover:underline">
              {fmt(s.showFormer, { count: former.length })}
            </Link>
          ))}
        {user.role === "superadmin" && (
          <p className="text-sm text-muted">
            <Link href="/settings/system#section-staff-categories" className="font-semibold text-ink underline-offset-2 hover:underline">
              {s.manageCategories}
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}

/** A heading above a plain list (no card inside a card). */
function Group({ title, count, id, children, after }: { title: string; count: string; id: string; children: React.ReactNode; after?: React.ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        <span className="text-sm text-muted">{count}</span>
      </div>
      <div className="overflow-hidden rounded-card border border-line/80 bg-surface shadow-card">{children}</div>
      {after}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-4 py-6 text-center text-sm text-muted sm:px-5">{children}</p>;
}

/** One plain-text fact on a row; colour only for what needs attention. */
function Tag({ children, tone }: { children: React.ReactNode; tone?: "danger" | "warning" | "strong" }) {
  return (
    <span
      className={cn(
        "text-xs sm:whitespace-nowrap", // on phones a long one wraps, so it never runs under the call buttons
        tone === "danger" ? "font-semibold text-brand-700" : tone === "warning" ? "font-semibold text-warning-600" : tone === "strong" ? "font-semibold text-ink-soft" : "text-muted",
      )}
    >
      {children}
    </span>
  );
}

function Row({
  href,
  avatar,
  name,
  tags,
  telegram,
  detail,
  phone,
  s,
}: {
  href: string | null;
  avatar: React.ReactNode;
  name: string;
  tags: React.ReactNode[];
  telegram: boolean;
  detail?: string;
  phone: string | null;
  s: Dictionary["staff"];
}) {
  const wa = phone ? whatsAppHref(phone) : null;
  const shown = tags.filter(Boolean);
  // Round, equal-size (1:1) call buttons above the row link; 44 px touch target.
  const round =
    "relative z-10 grid size-[44px] shrink-0 place-items-center rounded-full border transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transform-none";
  return (
    <li className={cn("relative flex min-h-16 items-center gap-3 px-4 py-3 sm:px-5", href && "transition-colors duration-150 ease-out has-[a[data-row]:hover]:bg-canvas/60")}>
      <span className="shrink-0">{avatar}</span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          {href ? (
            // The whole row opens the person (the link covers it); the call buttons sit above.
            <Link href={href} data-row className="truncate font-semibold after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-card focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand-600">
              {name}
            </Link>
          ) : (
            <span className="truncate font-semibold">{name}</span>
          )}
          {telegram && (
            <span className="shrink-0 text-info-600" title={s.telegramOn}>
              <Send className="size-3.5" aria-hidden="true" />
              <span className="sr-only">{s.telegramOn}</span>
            </span>
          )}
        </div>
        {shown.length > 0 && <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">{shown}</div>}
        {detail && <p className="mt-0.5 truncate text-xs text-muted">{detail}</p>}
      </div>
      {phone && (
        <span className="flex shrink-0 gap-2">
          <a href={telHref(phone)} className={cn(round, "border-success-600/25 bg-success-50 text-success-600 hover:border-success-600/60")} aria-label={fmt(s.callName, { name })} title={s.call}>
            <CallIcon className="size-[18px]" />
          </a>
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(round, "border-line-strong bg-surface hover:bg-canvas")} aria-label={fmt(s.whatsappName, { name })} title={s.whatsapp}>
              <WhatsAppLogo className="size-5" />
            </a>
          )}
        </span>
      )}
    </li>
  );
}
