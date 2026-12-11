// Staff: everyone who works with the executive in one list: office staff (logins) and drivers.
// Phones are shown as Call / WhatsApp buttons. A PA sees the people on their own executives only.
import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle, Phone, Send } from "lucide-react";
import { Badge, ButtonLink, PageHeader, cn } from "@/components/ui";
import { Avatar } from "@/components/avatar";
import { MANAGERS, requireUser, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { USER_MANAGERS } from "@/lib/permissions";
import { FIELD, openField } from "@/lib/field-crypto";
import { telHref, whatsAppHref } from "@/lib/programme-contacts";
import { todayKey, parseDateKey } from "@/lib/time";
import { staffContacts } from "@/server/staff";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries/en";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).staff.title };
}

const OFFICE_ROLES = ["superadmin", "admin", "pa"];

export default async function StaffPage() {
  const [user, t, locale] = await Promise.all([requireUser(MANAGERS), getDictionary(), getLocale()]);
  const s = t.staff;
  const execIds = await visibleExecutiveIds(user);
  const userAdmin = USER_MANAGERS.includes(user.role);
  // Office staff: everyone for administrators (blocked accounts marked); for a PA, the PAs on the
  // executives they look after, never blocked or deleted accounts.
  const people = await prisma.user.findMany({
    where: {
      deletedAt: null,
      role: { in: OFFICE_ROLES },
      ...(userAdmin ? {} : { banned: { not: true } }),
      ...(execIds === null ? {} : { OR: [{ id: user.id }, { role: "pa", paAssignments: { some: { executiveId: { in: execIds } } } }] }),
    },
    select: {
      id: true,
      name: true,
      role: true,
      banned: true,
      telegramLink: { select: { id: true } },
      paAssignments: { where: execIds === null ? {} : { executiveId: { in: execIds } }, select: { role: true, executive: { select: { name: true } } } },
    },
    orderBy: { name: "asc" },
  });
  const contacts = await staffContacts(people.map((p) => p.id));
  // Drivers serve the whole office; a PA with no executive yet sees none (as everywhere else).
  const drivers =
    execIds !== null && execIds.length === 0
      ? []
      : await prisma.driver.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, phoneSealed: true, licenceExpiry: true } });
  const today = parseDateKey(todayKey())!;

  return (
    <>
      <PageHeader
        title={s.title}
        description={s.desc}
        actions={
          <>
            {userAdmin && (
              <ButtonLink href="/settings/users" variant="secondary">
                {s.addPerson}
              </ButtonLink>
            )}
            <ButtonLink href="/travel/fleet/drivers/new" variant="secondary">
              {s.addDriver}
            </ButtonLink>
          </>
        }
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Group title={s.people} count={people.length === 1 ? s.countOne : fmt(s.count, { count: people.length })} id="staff-people">
          {people.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted sm:px-5">{s.noPeople}</p>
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
                    href={userAdmin ? `/settings/users/${p.id}` : null}
                    avatar={<Avatar userId={p.id} name={p.name} photoVersion={c?.photoVersion} />}
                    name={p.name}
                    tags={
                      <>
                        <span className="text-xs text-muted">{t.roles[p.role as keyof typeof t.roles] ?? p.role}</span>
                        {p.banned && <Badge tone="danger">{t.users.blocked}</Badge>}
                        <span className={cn("inline-flex items-center gap-1 text-xs", p.telegramLink ? "text-info-600" : "text-muted")}>
                          <Send className="size-3" aria-hidden="true" />
                          {p.telegramLink ? s.telegramOn : s.telegramOff}
                        </span>
                      </>
                    }
                    detail={detail}
                    phone={c?.phone ?? null}
                    s={s}
                  />
                );
              })}
            </ul>
          )}
        </Group>

        <Group title={s.drivers} count={drivers.length === 1 ? s.countOne : fmt(s.count, { count: drivers.length })} id="staff-drivers">
          {drivers.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted sm:px-5">{s.noDrivers}</p>
          ) : (
            <ul className="divide-y divide-line">
              {drivers.map((d) => {
                const expired = d.licenceExpiry && d.licenceExpiry < today;
                return (
                  <Row
                    key={d.id}
                    href={`/travel/fleet/drivers/${d.id}`}
                    avatar={<Avatar userId={d.id} name={d.name} />}
                    name={d.name}
                    tags={
                      <>
                        <span className="text-xs text-muted">{s.driver}</span>
                        {d.licenceExpiry && (
                          <span className={cn("text-xs", expired ? "font-semibold text-brand-700" : "text-muted")}>
                            {fmt(expired ? s.licenceExpired : s.licenceEnds, { date: shortDate(d.licenceExpiry, locale) })}
                          </span>
                        )}
                      </>
                    }
                    phone={openField(d.phoneSealed, FIELD.driverPhone)}
                    s={s}
                  />
                );
              })}
            </ul>
          )}
        </Group>
      </div>
    </>
  );
}

/** A heading above a plain list (no card inside a card). */
function Group({ title, count, id, children }: { title: string; count: string; id: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        <span className="text-sm text-muted">{count}</span>
      </div>
      <div className="overflow-hidden rounded-card border border-line/80 bg-surface shadow-card">{children}</div>
    </section>
  );
}

function Row({ href, avatar, name, tags, detail, phone, s }: { href: string | null; avatar: React.ReactNode; name: string; tags: React.ReactNode; detail?: string; phone: string | null; s: Dictionary["staff"] }) {
  const wa = phone ? whatsAppHref(phone) : null;
  // Round, equal-size (1:1) call buttons; 44 px touch target.
  const round = "grid size-[44px] shrink-0 place-items-center rounded-full border border-line text-ink-soft transition-[background-color,transform] duration-150 ease-out hover:bg-canvas active:scale-[0.97] motion-reduce:transform-none";
  return (
    <li className="flex items-center gap-3 px-4 py-3 sm:px-5">
      <span className="shrink-0">{avatar}</span>
      <div className="min-w-0 flex-1">
        {href ? (
          <Link href={href} className="block truncate font-semibold hover:underline">
            {name}
          </Link>
        ) : (
          <span className="block truncate font-semibold">{name}</span>
        )}
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">{tags}</div>
        {detail && <p className="mt-0.5 truncate text-xs text-muted">{detail}</p>}
      </div>
      {phone ? (
        <span className="flex shrink-0 gap-2">
          <a href={telHref(phone)} className={round} aria-label={fmt(s.callName, { name })} title={s.call}>
            <Phone className="size-[18px]" aria-hidden="true" />
          </a>
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className={round} aria-label={fmt(s.whatsappName, { name })} title={s.whatsapp}>
              <MessageCircle className="size-[18px]" aria-hidden="true" />
            </a>
          )}
        </span>
      ) : (
        <span className="shrink-0 text-xs text-muted">{s.noPhone}</span>
      )}
    </li>
  );
}
