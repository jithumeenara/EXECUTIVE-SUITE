import { Suspense, type ReactNode } from "react";
import { InstallBar } from "@/components/install-app";
import { MainNav } from "@/components/shell/main-nav";
import { SwipeTabs } from "@/components/shell/swipe-tabs";
import { TapOrigin } from "@/components/shell/tap-origin";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { LanguageProvider } from "@/i18n/client";
import { dictionaryFor, wordsFor, getLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/authz";
import { clientWords } from "@/lib/client-words";
import { withTitle } from "@/lib/member-title";
import { houseOf } from "@/lib/term";
import { homeViewOf } from "@/server/home-view";
import { getMember } from "@/server/member";

/**
 * The frame of every signed-in page: the menu and the language. `full` pages (day, programme, add
 * form, trip) have no bottom bar on the phone; on a wide screen the side bar stays.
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
  const words = user ? withTitle(await wordsFor(locale), await getMember()) : dictionaryFor(locale);
  return (
    <LanguageProvider locale={locale} t={clientWords(words, user?.role ?? null, user?.addsLogins)}>
      <div lang={locale} className={full ? "with-nav is-full" : "with-nav"}>
        <TapOrigin />
        <SwipeTabs />
        <main className="page-frame">
          {full ? null : <InstallBar />}
          {children}
        </main>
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

/** "Member of Parliament" or "Member of Legislative Assembly", after the post in Settings; only after sign-in. */
async function MemberTitle({ titles }: { titles: Record<"parliament" | "assembly", string> }) {
  if (!(await getCurrentUser())) return null;
  const member = await getMember();
  return member ? <small>{titles[houseOf(member.post)]}</small> : null;
}
