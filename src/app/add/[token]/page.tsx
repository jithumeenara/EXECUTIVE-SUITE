import { io } from "next/cache";
import { cookies } from "next/headers";
import { suspended } from "@/components/page-boundary";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { clientWords } from "@/lib/client-words";
import { LanguageProvider } from "@/i18n/client";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt } from "@/i18n/format";
import { isLocale, LOCALE_COOKIE, type Locale } from "@/i18n/locale";
import { dictionaryFor } from "@/i18n/server";
import { untilText } from "@/lib/organiser-link";
import { todayKey } from "@/lib/time";
import { getMember } from "@/server/member";
import { kindName, withKinds } from "@/lib/kinds";
import { kindRows } from "@/server/kinds";
import { linkByToken } from "@/server/organiser-links";
import { OrganiserForm } from "./organiser-form";

export const metadata = { title: "Programme" };

/**
 * The organiser's page: no login, no menu, nothing of the office but the member's name. A link that
 * is over, ended or never existed reads the same. The language is the visitor's own choice, else the
 * one of the person who made the link (?l=ml).
 */
export default suspended(async function OrganiserPage({ params, searchParams }: PageProps<"/add/[token]">) {
  await io();
  const [{ token }, q, jar] = await Promise.all([params, searchParams, cookies()]);
  const own = jar.get(LOCALE_COOKIE)?.value;
  const locale: Locale = isLocale(own) ? own : q.l === "ml" ? "ml" : "en";
  const t = dictionaryFor(locale);
  const o = t.organiser;
  const link = await linkByToken(token, new Date());
  const member = link.state === "open" ? await getMember() : null;
  // Only the words of this page go to a visitor's browser.
  const shown = clientWords(t, null);
  const words = { common: t.common, prog: t.prog, time: t.time, organiser: o, here: t.here, refusals: shown.refusals } as unknown as Dictionary;
  return (
    <LanguageProvider locale={locale} t={words}>
      <main className="add-page" lang={locale}>
        <div className="login-top">
          <LanguageToggle />
        </div>
        {link.state === "open" && link.expiresAt ? (
          <>
            <h1>{member ? fmt(o.titleFor, { member: member.name }) : o.title}</h1>
            <p className="note">{fmt(o.lead, { time: untilText(link.expiresAt, new Date()) })}</p>
            <OrganiserForm token={token} kind={kindName(withKinds(t, await kindRows()), link.kind)} today={todayKey()} />
          </>
        ) : (
          <>
            <h1>{link.state === "used" ? o.sentTitle : o.overTitle}</h1>
            <p className="note" role="status">
              {link.state === "used" ? o.sentText : o.overText}
            </p>
          </>
        )}
      </main>
    </LanguageProvider>
  );
});
