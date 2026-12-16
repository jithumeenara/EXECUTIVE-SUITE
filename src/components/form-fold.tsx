"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useFormCtx } from "@/components/form";
import { cn } from "@/components/ui";

/**
 * A part of a form that is not needed every time: one row that says what is in it, opened with a tap.
 * Closed fields are still sent with the form. When the server refuses one of its fields, it opens.
 */
export function FormFold({
  icon,
  title,
  empty,
  initial = "",
  fields,
  said,
  children,
}: {
  icon: ReactNode;
  title: string;
  /** Second line while nothing is filled in. */
  empty: string;
  /** What is already in it when the form opens. */
  initial?: string;
  /** Names (or beginnings of names) of its fields. */
  fields: string[];
  /** What is in it now, in a few words; "" when nothing. */
  said: (form: FormData) => string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const { state } = useFormCtx();
  const [words, setWords] = useState(initial);
  const refused = Object.keys(state.fieldErrors ?? {}).some((name) => fields.some((f) => name.startsWith(f)));
  useEffect(() => {
    if (refused && ref.current) ref.current.open = true;
  }, [refused, state]);
  const look = () => {
    const form = ref.current?.closest("form");
    if (form) setWords(said(new FormData(form)));
  };
  return (
    <details ref={ref} className="group/fold" onToggle={look} onChange={look}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-2 transition-colors duration-150 ease-out hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden">
        <span className="shrink-0 text-ink-soft [&>svg]:size-5" aria-hidden="true">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{title}</span>
          <span className={cn("block truncate text-xs group-open/fold:hidden", words ? "font-medium text-ink-soft" : "text-muted")}>{words || empty}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted transition-transform duration-200 ease-out group-open/fold:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <div className="px-4 pb-4 pt-2">{children}</div>
    </details>
  );
}
