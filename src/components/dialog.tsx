"use client";

import { useId, useRef, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { X } from "lucide-react";
import { buttonClass, cn } from "@/components/ui";

/**
 * A button that opens a popup (native <dialog>, so focus moves in, Esc closes it and the page behind
 * cannot be used). On phones it fills the screen width and rises from the bottom.
 */
export function DialogButton({
  label,
  title,
  description,
  icon,
  variant = "primary",
  size = "md",
  className,
  ariaLabel,
  onOpen,
  children,
}: {
  label: ReactNode;
  /** Name for screen readers when the button shows only an icon. */
  ariaLabel?: string;
  title: string;
  description?: string;
  icon?: ReactNode;
  variant?: "primary" | "secondary" | "danger";
  size?: "sm" | "md";
  className?: string;
  /** Just before it opens: for content that is made only when needed. */
  onOpen?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOnBackdrop = useRef(false);
  const id = useId();
  function open() {
    const d = ref.current;
    if (!d) return;
    // Drawn at once, so the first field is there to move into.
    if (onOpen) flushSync(onOpen);
    d.showModal();
    // Start in the first field with a mouse or keyboard; on touch screens wait for a tap (no sudden keyboard).
    if (window.matchMedia("(pointer: fine)").matches) d.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea")?.focus();
  }
  return (
    <>
      <button type="button" onClick={open} className={buttonClass(variant, size, className)} aria-haspopup="dialog" aria-label={ariaLabel}>
        {icon}
        {label}
      </button>
      <dialog
        ref={ref}
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-desc` : undefined}
        onPointerDown={(e) => {
          pressedOnBackdrop.current = e.target === ref.current;
        }}
        onClick={(e) => {
          // A tap on the dimmed backdrop closes it; selecting text and letting go outside does not.
          if (e.target === ref.current && pressedOnBackdrop.current) ref.current.close();
          pressedOnBackdrop.current = false;
        }}
        onFocus={(e) => {
          // Keep the field being typed in above the phone keyboard.
          const el = e.target as HTMLElement;
          if (el.matches("input, select, textarea")) setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
        }}
        className={cn(
          "m-0 mt-auto w-full max-w-none rounded-t-2xl bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40",
          "sm:m-auto sm:w-[32rem] sm:max-w-[calc(100vw-2rem)] sm:rounded-2xl",
        )}
      >
        <div className="max-h-[85dvh] overflow-y-auto p-5 sm:p-6">
          <div className="mb-4 flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 id={`${id}-title`} className="text-lg font-bold">
                {title}
              </h2>
              {description && (
                <p id={`${id}-desc`} className="mt-1 text-sm text-muted">
                  {description}
                </p>
              )}
            </div>
            <button type="button" onClick={() => ref.current?.close()} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-canvas" aria-label="Close">
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}
