"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { Route } from "next";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icons";
import { homeTab, type HomeView } from "@/lib/home-view";
import type { MascotUrgent as Told } from "@/server/mascot-now";
import "@/app/mascot.css";

/** Loaded only when there is something to say: no page opens slower for it. */
const MascotStage = dynamic(() => import("./stage").then((m) => m.MascotStage), { ssr: false });

/** So often it is asked while somebody looks, and never more often than the second one. */
const ASK_MS = 60_000;
const LEAST_MS = 15_000;
/** Long enough for its three lines. */
const SHOW_MS = 30_000;
const KEY = "es.mascot.told";
const KEPT = 20;

/**
 * The card that is open, for as long as it stands. Every group of pages has its own frame, and the one that was left is kept
 * hidden: so the card goes along to the next page, and never stands there again when somebody comes back.
 */
let open: { me: string; told: Told; until: number } | null = null;
/** Told since the app was loaded; also where the browser keeps nothing. */
const said = new Set<string>();

const told = (): string[] => {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(x) ? x.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
};
const keep = (key: string) => {
  try {
    localStorage.setItem(KEY, JSON.stringify([...told().filter((k) => k !== key), key].slice(-KEPT)));
  } catch {
    /* Private mode: told again on the next page load. */
  }
};
/**
 * In an emergency, and only then, the mascot comes on whatever page is open (owner, 1 Jan 2027): a small card at
 * the top, once for each matter, that goes by itself. It waits while a sheet or a question is open.
 */
export function MascotUrgent({ me, words, home }: { /** Whose login: another one on this device is told for itself. */ me: string; words: { name: string; open: string; close: string }; home: HomeView }) {
  const path = usePathname();
  const tab = useSearchParams().get("tab") ?? undefined;
  /** The dashboard is open, or on its way: the mascot stands there and says it itself. */
  const stage = path === "/" && homeTab(tab, home) === "dashboard";
  const onStage = useRef(stage);
  useEffect(() => {
    onStage.current = stage;
  }, [stage]);
  const [now, setNow] = useState<Told | null>(null);
  /** This frame is the one that is seen. */
  const live = useRef(false);
  const last = useRef(0);

  const leave = useCallback(() => {
    open = null;
    setNow(null);
  }, []);
  const ask = useCallback(async () => {
    if (document.hidden || Date.now() - last.current < LEAST_MS) return;
    last.current = Date.now();
    const r = await fetch("/api/mascot", { cache: "no-store" })
      .then((x) => (x.ok ? (x.json() as Promise<{ urgent: Told | null }>) : null))
      // No network: the next time.
      .catch(() => null);
    if (!r || !live.current) return;
    const u = r.urgent;
    if (!u) return leave();
    if (open?.me === me && open.told.key === u.key) {
      open.told = u;
      return setNow(u);
    }
    const key = `${me}:${u.key}`;
    if (said.has(key) || told().includes(key) || document.hidden || [...document.querySelectorAll("dialog[open]")].some((d) => d.getClientRects().length)) return;
    said.add(key);
    keep(key);
    if (onStage.current) return;
    open = { me, told: u, until: Date.now() + SHOW_MS };
    setNow(u);
  }, [leave, me]);

  useEffect(() => {
    live.current = true;
    // It stood on the page before this one.
    const along = setTimeout(() => open?.me === me && open.until > Date.now() && setNow(open.told));
    return () => {
      clearTimeout(along);
      live.current = false;
      setNow(null);
    };
  }, [me]);

  useEffect(() => {
    const go = () => void ask();
    const first = setTimeout(go, 1500);
    const timer = setInterval(go, ASK_MS);
    document.addEventListener("visibilitychange", go);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", go);
    };
  }, [ask, path]);

  const key = now?.key;
  useEffect(() => {
    if (!key) return;
    const timer = setTimeout(leave, Math.max(0, (open?.until ?? 0) - Date.now()));
    return () => clearTimeout(timer);
  }, [key, leave]);

  if (!now || stage) return null;
  return (
    <aside className="mascot-urgent" role="status" aria-label={words.name}>
      <MascotStage key={now.key} view={now.view} name={words.name} ask={ask} />
      <div className="mascot-urgent-do">
        <Link href={now.href as Route} className="press" onClick={leave}>
          {words.open}
        </Link>
        <button type="button" className="press" onClick={leave}>
          <Icon name="close" />
          {words.close}
        </button>
      </div>
    </aside>
  );
}
