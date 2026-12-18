"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { LogOut, UserRound } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { LockForm } from "@/components/form";
import { clearOfflineDay } from "@/components/offline-day";
import { signOutAction } from "@/app/actions/auth";
import { useT } from "@/i18n/client";

/**
 * The photo in the phone header: one tap opens a small list with Profile and Sign out.
 * A disclosure (button + list), closed by a tap outside (which also covers the other links), Escape or Profile.
 */
export function AccountMenu({ userId, name, roleLabel, photoVersion }: { userId: string; name: string; roleLabel: string; photoVersion: number | null }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const item = "flex h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] font-medium hover:bg-canvas";

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={t.common.yourAccount}
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen((v) => !v)}
        className="grid size-[44px] place-items-center rounded-full transition-transform duration-150 ease-out active:scale-[0.96] motion-reduce:transform-none"
      >
        <Avatar userId={userId} name={name} photoVersion={photoVersion} />
      </button>
      {open && (
        <div
          id={panel}
          className="absolute right-0 top-full z-50 mt-2 w-60 origin-top-right rounded-card border border-line bg-surface p-1.5 shadow-card transition-[opacity,transform] duration-150 ease-out starting:scale-95 starting:opacity-0 motion-reduce:transition-none"
        >
          <div className="border-b border-line px-3 pb-2.5 pt-2">
            <div className="truncate text-sm font-semibold">{name}</div>
            <div className="truncate text-xs text-muted">{roleLabel}</div>
          </div>
          <ul className="pt-1.5">
            <li>
              <Link href="/settings/profile" className={item} onClick={() => setOpen(false)}>
                <UserRound className="size-5 text-muted" aria-hidden="true" />
                {t.settingsMenu.profile}
              </Link>
            </li>
            <li>
              <LockForm action={signOutAction}>
                <button type="submit" onClick={() => clearOfflineDay()} className={`${item} text-brand-700`}>
                  <LogOut className="size-5" aria-hidden="true" />
                  {t.common.signOut}
                </button>
              </LockForm>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
