"use client";

import { useOptimistic, useTransition } from "react";
import { Check } from "lucide-react";
import { cn } from "@/components/ui";
import { toggleTask } from "./actions";

export function TaskToggle({ id, done, title }: { id: string; done: boolean; title: string }) {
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
        aria-label={optimistic ? `Mark “${title}” as not done` : `Mark “${title}” as done`}
        className={cn(
          "grid size-7 shrink-0 place-items-center rounded-md border-2 transition-colors",
          optimistic ? "border-brand-600 bg-brand-600 text-white" : "border-line-strong bg-surface hover:border-brand-600",
        )}
      >
        {optimistic && <Check className="size-4" strokeWidth={3} aria-hidden="true" />}
      </button>
    </form>
  );
}
