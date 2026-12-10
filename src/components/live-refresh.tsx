"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const POLL_MS = 20_000;
const MAX_AGE_MS = 5 * 60_000;

/**
 * Keeps a page current while it is open: when anyone saves a change (a new audit entry) the page
 * re-renders from the server, and at least every 5 minutes so "Now / Next" moves with the clock.
 * Polls only while the tab is visible. The endpoint returns a change marker, nothing else.
 */
export function LiveRefresh() {
  const router = useRouter();
  useEffect(() => {
    let marker: string | null = null;
    let last = Date.now();
    let stopped = false;
    const refresh = () => {
      last = Date.now();
      router.refresh();
    };
    const check = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/live", { cache: "no-store", credentials: "same-origin" });
        if (res.status === 401 || res.redirected) return window.location.reload(); // signed out: show the login page
        if (!res.ok) return;
        const { v } = (await res.json()) as { v: string };
        if (marker !== null && v !== marker) return void ((marker = v), refresh());
        marker = v;
        if (Date.now() - last > MAX_AGE_MS) refresh();
      } catch {
        // offline: try again next time
      }
    };
    const id = window.setInterval(check, POLL_MS);
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    void check();
    return () => {
      stopped = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);
  return null;
}
