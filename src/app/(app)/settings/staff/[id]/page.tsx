// Settings → Staff → one person: details, login (given and set by the Global Administrator), Telegram
// link and (drivers) recent trips.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KeyRound, Send } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui";
import { executiveFilter, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { USER_MANAGERS, canManageAccount } from "@/lib/permissions";
import { isGlobalAdmin } from "@/lib/hidden-admin";
import { staffLang } from "@/lib/tg-lang";
import { TelegramLanguageForm } from "@/components/telegram-language";
import { saveStaffTelegramLanguage, sendStaffTelegramTest } from "../actions";
import { TelegramTest } from "@/components/telegram-test";
import { testState } from "@/server/telegram/test-message";
import { kindOfRole, loginOver } from "@/lib/staff-access";
import { loginLabel } from "@/lib/login-name";
import { FIELD, openField } from "@/lib/field-crypto";
import { formatTime, toInputDate, todayKey } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { shortDate, shortDay } from "@/i18n/dates";
import { CATEGORY_SELECT, categoryView, staffCategories } from "@/server/staff-categories";
import { EndTelegramButton, StaffForm } from "../staff-form";
import { AccessForm, GiveLogin } from "../login-forms";
import type { AccessValues } from "../access-fields";

/** A category's first choices for a login. */
const ACCESS_DEFAULTS = { accessRange: true, accessTravel: true, accessMarkTrips: true, accessMarkProgrammes: true, accessContacts: true, accessWorksAsPa: true } as const;
const LOGIN = {
  id: true,
  email: true,
  role: true,
  banned: true,
  deletedAt: true,
  locale: true,
  telegramLanguage: true,
  telegramLink: { select: { linkedAt: true } },
  paAssignments: { select: { executiveId: true } },
  staffAccess: { select: { range: true, travel: true, markTrips: true, markProgrammes: true, seeContacts: true, validUntil: true, executives: { select: { executiveId: true } } } },
} as const;

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).staff.title };
}

export default async function StaffMemberPage({ params }: PageProps<"/settings/staff/[id]">) {
  const [user, t, locale] = await Promise.all([requireUser(USER_MANAGERS), getDictionary(), getLocale()]);
  const s = t.staff;
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [d, categories] = await Promise.all([
    prisma.driver.findUnique({ where: { id }, include: { telegramLink: { select: { linkedAt: true } }, category: { select: { ...CATEGORY_SELECT, ...ACCESS_DEFAULTS } }, user: { select: LOGIN } } }),
    staffCategories(locale),
  ]);
  if (!d) notFound();
  const login = d.user && !d.user.deletedAt ? d.user : null;
  // The login: its choices now, or the category's first choices.
  const c = d.category;
  const defaults: AccessValues = {
    range: c?.accessRange ?? "TODAY",
    travel: c?.accessTravel ?? "OWN",
    markTrips: c?.accessMarkTrips ?? true,
    markProgrammes: c?.accessMarkProgrammes ?? false,
    seeContacts: c?.accessContacts ?? false,
    kind: c?.accessWorksAsPa ? "pa" : "limited",
  };
  const a = d.user?.staffAccess;
  // A login's own kind; somebody without one yet starts with their category's choice.
  const kind = kindOfRole(d.user?.role);
  const access: AccessValues = a ? { range: a.range, travel: a.travel, markTrips: a.markTrips, markProgrammes: a.markProgrammes, seeContacts: a.seeContacts, kind } : { ...defaults, kind };
  const chosen = a ? a.executives.map((x) => x.executiveId) : (d.user?.paAssignments.map((x) => x.executiveId) ?? []);
  // A login with a last day: kept as it is, also when that day has passed. A relief driver is offered one first.
  const today = todayKey();
  const until = kind === "limited" ? (a?.validUntil ?? null) : null;
  const over = loginOver(until, new Date());
  const end = { lasts: (d.user ? until !== null : d.isDriver && d.kind === "RELIEF") ? ("until" as const) : ("always" as const), day: until ? toInputDate(until) : today, today };
  // The chat of their account (PA, Admin) gets their trips too.
  const telegram = d.user?.telegramLink ?? d.telegramLink;
  // The same rule as the server: an Admin login's details only by the Global Administrator.
  const mayChange = !login || login.role === "staff" || canManageAccount(user.role, login.role);
  const test = telegram ? await testState({ driverId: d.id, userId: d.userId }, telegram.linkedAt) : null;
  const when = (x: Date) => `${shortDate(x, locale)}, ${formatTime(x)}`;
  // The Global Administrator and an Admin give logins and set them; only the Global Administrator
  // makes one work as an Admin or changes one that does (the same rule as login-actions.ts).
  const globalAdmin = isGlobalAdmin(user.role);
  const mayGive = d.active;
  const maySet = globalAdmin || kind !== "admin";
  const executives = mayGive || maySet ? await prisma.executive.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  const l = t.staffLogin;
  const category = d.category ? categoryView(d.category, locale) : null;
  // Recent trips: only those of executives this user may see.
  const trips = d.isDriver
    ? await prisma.journeySegment.findMany({
        where: { driverId: id, journey: await executiveFilter(user) },
        orderBy: { departAt: "desc" },
        take: 10,
        select: { id: true, departAt: true, fromPlace: true, toPlace: true, journeyId: true },
      })
    : [];
  const subtitle = [category?.label, d.isDriver && d.kind === "RELIEF" ? s.relief : null].filter(Boolean).join(" · ");
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <PageHeader title={d.name} description={subtitle || undefined} back={{ href: "/settings/staff", label: s.title }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <StaffForm
            categories={categories}
            canAddCategory={user.role === "superadmin"}
            values={{
              id: d.id,
              categoryId: d.categoryId ?? "",
              name: d.name,
              phone: openField(d.phoneSealed, FIELD.driverPhone) ?? "",
              kind: d.kind,
              licenceNumber: openField(d.licenceNumberSealed, FIELD.driverLicence) ?? "",
              licenceExpiry: toInputDate(d.licenceExpiry),
              notes: d.notes ?? "",
              active: d.active,
              shownAt: d.updatedAt.toISOString(),
            }}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={l.title} icon={<KeyRound aria-hidden="true" />} action={d.user?.banned ? <Badge tone="danger">{l.blocked}</Badge> : until ? <Badge tone={over ? "danger" : "warning"}>{fmt(over ? l.endedOn : l.worksUntil, { date: shortDate(until, locale) })}</Badge> : undefined} />
        <CardBody className="space-y-4">
          {d.user ? (
            <>
              <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
                <span className="min-w-0 break-words font-semibold">{fmt(l.signsInAs, { login: loginLabel(d.user.email) })}</span>
                <Link href={`/settings/users/${d.user.id}`} className="inline-flex min-h-11 items-center font-semibold text-brand-700 hover:underline sm:min-h-0">
                  {l.account}
                </Link>
              </p>
              {maySet ? (
                <div className="border-t border-line pt-4">
                  <AccessForm driverId={d.id} values={access} end={end} executives={executives} chosen={chosen} allowAdmin={globalAdmin} />
                </div>
              ) : (
                <p className="text-sm text-muted">{kind === "admin" ? l.summaryAdmin : kind === "pa" ? l.summaryPa : `${l[access.range]} · ${access.travel === "OWN" ? l.OWN : l.ALL_TRIPS}`}</p>
              )}
            </>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted">{!d.active ? l.inactive : l.none}</p>
              {mayGive && <GiveLogin driverId={d.id} name={d.name} defaults={defaults} end={end} executives={executives} allowAdmin={globalAdmin} />}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Telegram" icon={<Send aria-hidden="true" />} />
        <CardBody className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">{telegram ? fmt(s.telegramLinked, { date: shortDate(telegram.linkedAt, locale) }) : s.telegramHow}</p>
            {d.telegramLink && <EndTelegramButton id={d.id} />}
          </div>
          {telegram && test && mayChange && (
            <TelegramTest
              action={sendStaffTelegramTest}
              hidden={{ id: d.id }}
              title={t.account.telegram.testTitle}
              tested={test.kind === "ok"}
              badge={test.kind === "ok" ? t.account.telegram.testBadge : t.account.telegram.notTestedBadge}
              line={test.kind === "ok" ? fmt(s.telegramTested, { when: when(test.at) }) : test.kind === "waiting" ? fmt(s.telegramTestWaiting, { when: when(test.sentAt) }) : s.telegramNotTested}
              button={s.telegramTest}
            />
          )}
          {mayChange && (
            <div className="border-t border-line pt-4">
              <TelegramLanguageForm action={saveStaffTelegramLanguage} value={staffLang(d, login)} staff hidden={{ id: d.id }} />
            </div>
          )}
        </CardBody>
      </Card>

      {d.isDriver && (
        <Card>
          <CardHeader title={s.trips} />
          <CardBody>
            {trips.length === 0 ? (
              <p className="text-sm text-muted">{s.noTrips}</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {trips.map((trip) => (
                  <li key={trip.id} className="py-2.5">
                    <Link href={`/travel/${trip.journeyId}`} className="font-semibold hover:underline">
                      {trip.fromPlace} → {trip.toPlace}
                    </Link>
                    <span className="block text-muted">{shortDay(trip.departAt, locale)} · {formatTime(trip.departAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
