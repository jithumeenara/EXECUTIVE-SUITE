"use client";

import { useOptimistic, useTransition } from "react";
import { Check } from "lucide-react";
import { cn } from "@/components/ui";
import { fmt } from "@/i18n";
import { useT } from "@/i18n/client";
import { toggleTask } from "./actions";

export function TaskToggle({ id, done, title }: { id: string; done: boolean; title: string }) {
  const t = useT().tasks;
  const [optimistic, setOptimistic] = useOptimistic(done);
  const [, start] = useTransition();
  return (
    <form
      action={(fd) => {
        start(async () => {
          setOptimistic(!optimistic);
          await toggleTask(fd);
        });
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="done" value={String(!optimistic)} />
      <button
        type="submit"
        aria-pressed={optimistic}
        aria-label={fmt(optimistic ? t.markNotDone : t.markDone, { title })}
        className={cn(
          "grid size-7 shrink-0 place-items-center rounded-md border-2 transition-colors",
          optimistic ? "border-fill bg-fill text-white" : "border-line-strong bg-surface hover:border-brand-600",
        )}
      >
        {optimistic && <Check className="size-4" strokeWidth={3} aria-hidden="true" />}
      </button>
    </form>
  );
}
