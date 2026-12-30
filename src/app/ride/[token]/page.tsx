import { io } from "next/cache";
import { cookies } from "next/headers";
import { suspended } from "@/components/page-boundary";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { CallLink } from "@/components/ui/contact";
import { Icon } from "@/components/ui/icons";
import { clientWords } from "@/lib/client-words";
import { LanguageProvider } from "@/i18n/client";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { clockWords, dmy, fmt } from "@/i18n/format";
import { isLocale, LOCALE_COOKIE, type Locale } from "@/i18n/locale";
import { dictionaryFor } from "@/i18n/server";
import { formatTime, istDateKey } from "@/lib/time";
import { getMember } from "@/server/member";
import { rideByToken } from "@/server/ride-links";
import { RideForm } from "./ride-form";

export const metadata = { title: "Vehicle" };

/**
 * One arrival, for who arranges the vehicle there or for its driver: no login, no menu, nothing else of
 * the office. A link that is over, ended or never existed reads the same.
 */
export default suspended(async function RidePage({ params, searchParams }: PageProps<"/ride/[token]">) {
  await io();
  const [{ token }, q, jar] = await Promise.all([params, searchParams, cookies()]);
  const own = jar.get(LOCALE_COOKIE)?.value;
  const locale: Locale = isLocale(own) ? own : q.l === "ml" ? "ml" : "en";
  const t = dictionaryFor(locale);
  const w = t.ridePage;
  const link = await rideByToken(token, new Date());
  const a = link.arrival;
  const member = a ? await getMember() : null;
  // Only the words of this page go to a visitor's browser.
  const words = { common: t.common, time: t.time, ridePage: w, filePick: t.filePick, refusals: clientWords(t, null).refusals } as unknown as Dictionary;
  const at = (d: Date) => clockWords(formatTime(d));
  return (
    <LanguageProvider locale={locale} t={words}>
      <main className="add-page ride-page" lang={locale}>
        <div className="add-lang">
          <LanguageToggle />
        </div>
        {a ? (
          <>
            <h1>{fmt(link.purpose === "driver" ? w.driverTitle : w.fillTitle, { member: member?.name ?? "" })}</h1>
            <section className="tk-card">
              <p className="ride-when">
                <Icon name={a.mode === "train" ? "train" : "flight"} />
                <b>{at(a.at)}</b>
                <span>{dmy(istDateKey(a.at))}</span>
              </p>
              {a.was && +a.was !== +a.at ? <p className="trip-warn">{fmt(w.newTime, { time: at(a.was) })}</p> : null}
              <p className="tk-said">
                <small>{w.where}</small> <b>{a.to}</b>
              </p>
              {a.carrier ? (
                <p className="tk-said">
                  <small>{w.number}</small> {a.carrier}
                </p>
              ) : null}
              {a.wait ? (
                <p className="tk-said">
                  <small>{w.wait}</small> {a.wait}
                </p>
              ) : null}
              {a.landed ? <p className="tk-said">{w.landed}</p> : null}
              {a.point ? (
                <a className="btn-big btn-sec" href={`https://www.google.com/maps/search/?api=1&query=${a.point.latitude},${a.point.longitude}`} target="_blank" rel="noopener noreferrer">
                  <Icon name="map" /> {w.map}
                </a>
              ) : null}
            </section>
            {link.purpose === "fill" ? <RideForm token={token} /> : null}
            {link.contact ? (
              <section className="tk-card">
                <p className="tk-said">
                  <small>{w.callWhom}</small> <b>{link.contact.name}</b>
                </p>
                {link.contact.phone ? <CallLink phone={link.contact.phone}>{fmt(w.call, { name: link.contact.name })}</CallLink> : <p className="note">{w.callOnDay}</p>}
              </section>
            ) : null}
          </>
        ) : (
          <>
            <h1>{link.state === "used" ? w.sentTitle : w.overTitle}</h1>
            <p className="note" role="status">
              {link.state === "used" ? w.sentText : w.overText}
            </p>
          </>
        )}
      </main>
    </LanguageProvider>
  );
});
