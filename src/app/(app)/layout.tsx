import { Suspense } from "react";
import { AppNav } from "@/components/shell/app-nav";
import { Logo } from "@/components/logo";
import { OfflineBanner, OfflineDayOwner } from "@/components/offline-day";
import { EVERYONE, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { getOrganisationName } from "@/server/system-settings";
import { staffContacts } from "@/server/staff";
import { STAFF_KINDS } from "@/server/staff-view";
import { LanguageProvider } from "@/i18n/provider";

// The shell (layout frame) is static and loads instantly; the navigation needs the
// signed-in user, so it streams in behind its own Suspense boundary.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh lg:pl-64 print:pl-0">
      <Suspense fallback={<NavFallback />}>
        <LanguageProvider>
          <Navigation />
        </LanguageProvider>
      </Suspense>
      <OfflineBanner />
      <main className="pb-safe-nav mx-auto w-full max-w-7xl px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        {/* The words for the chosen language (EN / മ) reach every page and client component. */}
        <Suspense>
          <LanguageProvider>{children}</LanguageProvider>
        </Suspense>
      </main>
    </div>
  );
}

async function Navigation() {
  const user = await requireUser(EVERYONE);
  const [orgName, unread, contacts] = await Promise.all([getOrganisationName(), prisma.notification.count({ where: { userId: user.id, readAt: null, ...(user.staff ? { OR: STAFF_KINDS } : {}) } }), staffContacts([user.id])]);
  return (
    <>
      <OfflineDayOwner userId={user.id} />
      <AppNav userId={user.id} name={user.name} role={user.role} orgName={orgName} unread={unread} photoVersion={contacts.get(user.id)?.photoVersion ?? null} editExecutives={user.canEditExecutives} todayOnly={user.staff?.range === "TODAY"} />
    </>
  );
}

function NavFallback() {
  return (
    <>
      <aside className="print:hidden fixed inset-y-0 left-0 hidden w-64 border-r border-line bg-surface px-5 pt-6 lg:block">
        <Logo />
      </aside>
      <header className="print:hidden sticky top-0 z-30 flex h-14 items-center border-b border-line bg-surface px-4 lg:hidden">
        <Logo />
      </header>
    </>
  );
}
