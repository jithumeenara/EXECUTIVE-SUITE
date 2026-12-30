"use client";

import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { Icon, IconTile } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { INSTALL_EVENT, installWay, LATER_KEY, saidLater, type InstallWay } from "@/lib/install";

type AskEvent = Event & { prompt: () => Promise<unknown> };
declare global {
  interface Window {
    esInstall?: AskEvent | null;
  }
}

const listen = (tell: () => void) => {
  window.addEventListener(INSTALL_EVENT, tell);
  return () => window.removeEventListener(INSTALL_EVENT, tell);
};
const way = (): InstallWay =>
  installWay({ standalone: matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true, canAsk: !!window.esInstall, ua: navigator.userAgent, touchPoints: navigator.maxTouchPoints });
const later = () => {
  try {
    return saidLater(localStorage.getItem(LATER_KEY), Date.now());
  } catch {
    return false;
  }
};
/** On a phone or tablet, on the first page and the sign-in page, until "Later". */
const offered = () => ["ask", "ios"].includes(way()) && matchMedia("(pointer: coarse)").matches && !later();

function useInstall() {
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const start = async () => {
    const ask = window.esInstall;
    if (!ask) return setHelp(true);
    if (busy) return;
    setBusy(true);
    try {
      await ask.prompt();
    } catch {
      setHelp(true);
    } finally {
      // The browser lets one question be asked once.
      window.esInstall = null;
      setBusy(false);
      window.dispatchEvent(new Event(INSTALL_EVENT));
    }
  };
  return { help, busy, start, close: () => setHelp(false) };
}

function Steps({ open, onClose, ios }: { open: boolean; onClose: () => void; ios: boolean }) {
  const w = useT().install;
  const steps = ios ? [w.ios1, w.ios2, w.ios3] : [w.android1, w.android2, w.android3];
  return (
    <Sheet open={open} onClose={onClose} label={w.title}>
      <h2>{w.title}</h2>
      <ol className="install-steps">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="note">{ios ? w.iosOther : w.androidOther}</p>
      <button type="button" className="btn-big btn-sec" onClick={onClose}>
        {w.close}
      </button>
    </Sheet>
  );
}

/** One line on the first page and the sign-in page. */
export function InstallBar() {
  const w = useT().install;
  const path = usePathname();
  const show = useSyncExternalStore(listen, offered, () => false);
  const ios = useSyncExternalStore(listen, way, () => "none") === "ios";
  const { help, busy, start, close } = useInstall();
  if (!show || (path !== "/" && path !== "/login")) return null;
  const wait = () => {
    try {
      localStorage.setItem(LATER_KEY, String(Date.now()));
    } catch {
      // Asked again next time.
    }
    window.dispatchEvent(new Event(INSTALL_EVENT));
  };
  return (
    <section className="install-bar" aria-label={w.title}>
      <span className="install-mark" aria-hidden="true">
        ES
      </span>
      <b className="install-say">{w.title}</b>
      <button type="button" className="install-go press" onClick={start} disabled={busy} aria-busy={busy || undefined}>
        {ios ? w.how : w.go}
      </button>
      <button type="button" className="install-later press" onClick={wait} aria-label={w.later}>
        <Icon name="close" />
      </button>
      <Steps open={help} onClose={close} ios={ios} />
    </section>
  );
}

/** Settings: always there on a phone or a browser that can install, until it is the app. */
export function InstallRow() {
  const w = useT().install;
  const now = useSyncExternalStore(listen, way, () => "none");
  const { help, busy, start, close } = useInstall();
  if (now === "in" || now === "none") return null;
  return (
    <div className="list-box spaced install-row">
      <button type="button" className="list-row row-button" onClick={start} disabled={busy} aria-busy={busy || undefined}>
        <IconTile name="device" tone="blue" />
        <span>
          {w.title}
          <small>{w.note}</small>
        </span>
      </button>
      <Steps open={help} onClose={close} ios={now === "ios"} />
    </div>
  );
}
