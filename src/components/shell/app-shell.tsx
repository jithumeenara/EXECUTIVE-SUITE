import { Suspense, type ReactNode } from "react";
import { InstallBar } from "@/components/install-app";
import { MascotUrgent } from "@/components/mascot/urgent";
import { MainNav } from "@/components/shell/main-nav";
import { SwipeTabs } from "@/components/shell/swipe-tabs";
import { TapOrigin } from "@/components/shell/tap-origin";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { LanguageProvider } from "@/i18n/client";
import { dictionaryFor, wordsFor, getLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/authz";
import { clientWords } from "@/lib/client-words";
import { houseOf } from "@/lib/term";
import { homeViewOf } from "@/server/home-view";
import { mascotOf } from "@/server/mascot";
import { getMember } from "@/server/member";

/**
 * The frame of every signed-in page: the menu and the language. `full` pages (day, programme, add
 * form, trip) are opened from another one; on their forms the phone has no bottom bar (`noBar`).
 */
export function AppShell({ children, full = false }: { children: ReactNode; full?: boolean }) {
  return (
    <Suspense fallback={<div className={full ? "with-nav is-full" : "with-nav"} />}>
      <Shell full={full}>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children, full }: { children: ReactNode; full: boolean }) {
  const [locale, user] = await Promise.all([getLocale(), getCurrentUser()]);
  const words = user ? await wordsFor(locale) : dictionaryFor(locale);
  return (
    <LanguageProvider locale={locale} t={clientWords(words, user?.role ?? null, user?.addsLogins || user?.addsMember)}>
      <div lang={locale} className={full ? "with-nav is-full" : "with-nav"}>
        <TapOrigin />
        <SwipeTabs />
        <main className="page-frame">
          {full ? null : <InstallBar />}
          {children}
        </main>
        {user && (await mascotOf(user.id)).on ? <MascotUrgent me={user.id} home={await homeViewOf(user.id)} words={{ name: words.mascot.name, open: words.mascot.open, close: words.mascot.close }} /> : null}
        <MainNav
          home={user ? await homeViewOf(user.id) : undefined}
          brand={
            <>
              <span className="brand-mark" aria-hidden="true">
                ES
              </span>
              <span>
                <b>Executive Suite</b>
                <Suspense fallback={null}>
                  <MemberTitle titles={dictionaryFor(locale).member.titles} />
                </Suspense>
              </span>
            </>
          }
          extra={<LanguageToggle />}
        />
      </div>
    </LanguageProvider>
  );
}

/** MP or MLA, after the post in Settings; only after sign-in. */
async function MemberTitle({ titles }: { titles: Record<"parliament" | "assembly", string> }) {
  if (!(await getCurrentUser())) return null;
  const member = await getMember();
  return member ? <small>{titles[houseOf(member.post)]}</small> : null;
}
