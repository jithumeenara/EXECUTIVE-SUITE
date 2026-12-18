"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Check, RotateCcw } from "lucide-react";
import { cn } from "@/components/ui";
import { useT } from "@/i18n/client";
import { toggleTask } from "./actions";

/**
 * A task row that can be swiped right with a finger to mark it done (or, when done, to reopen it).
 * Touch and pen only: the mouse, keyboard and screen readers use the tick box in the row,
 * and vertical scrolling is left to the browser.
 */
export function SwipeRow({ id, done, enabled = true, className, children }: { id: string; done: boolean; enabled?: boolean; className?: string; children: ReactNode }) {
  const rowRef = useRef<HTMLLIElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const axis = useRef<"x" | "y" | null>(null);
  const swiped = useRef(false);
  const [dx, setDx] = useState(0);
  const [pending, startTransition] = useTransition();
  const t = useT().tasks;
  const threshold = () => Math.min(120, (rowRef.current?.offsetWidth ?? 320) * 0.35);

  if (!enabled) return <li className={className}>{children}</li>;

  const reset = () => {
    start.current = null;
    axis.current = null;
    setDx(0);
  };

  return (
    <li
      ref={rowRef}
      data-swipe-row=""
      className="relative overflow-hidden"
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" || pending) return;
        start.current = { x: e.clientX, y: e.clientY };
        axis.current = null;
        swiped.current = false;
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const mx = e.clientX - start.current.x;
        const my = e.clientY - start.current.y;
        if (!axis.current) {
          if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my)) {
            axis.current = "x";
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Pointer already gone: the move still works without capture.
            }
          } else if (Math.abs(my) > 10) {
            axis.current = "y";
          }
        }
        if (axis.current === "x") setDx(Math.max(0, Math.min(mx, rowRef.current?.offsetWidth ?? mx)));
      }}
      onPointerUp={() => {
        if (axis.current === "x") {
          swiped.current = true;
          if (dx >= threshold()) {
            const fd = new FormData();
            fd.set("id", id);
            fd.set("done", String(!done));
            startTransition(async () => {
              await toggleTask(fd);
            });
          }
        }
        reset();
      }}
      onPointerCancel={reset}
      onClickCapture={(e) => {
        // A swipe that started on a link must not open it.
        if (swiped.current) {
          e.preventDefault();
          e.stopPropagation();
          swiped.current = false;
        }
      }}
    >
      <div aria-hidden="true" className={cn("absolute inset-0 flex items-center gap-2 px-4 text-sm font-semibold", done ? "bg-ink-soft text-surface" : "bg-done text-white")}>
        {done ? <RotateCcw className="size-4" /> : <Check className="size-4" />}
        {done ? t.swipeReopen : t.swipeDone}
      </div>
      <div
        className={cn("relative touch-pan-y bg-surface", dx === 0 && "transition-transform motion-reduce:transition-none", pending && "opacity-60", className)}
        style={dx ? { transform: `translateX(${dx}px)` } : undefined}
      >
        {children}
      </div>
    </li>
  );
}
