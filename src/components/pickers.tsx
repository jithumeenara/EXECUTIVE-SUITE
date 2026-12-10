"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/components/ui";

/** Select that updates one query-string value on change (falls back to a GET form without JS). */
export function QuerySelect({
  param,
  value,
  options,
  label,
  className,
}: {
  param: string;
  value: string;
  options: { value: string; label: string }[];
  label: string;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [pending, start] = useTransition();
  return (
    <label className={cn("flex items-center gap-2 text-sm", className)}>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        aria-label={label}
        disabled={pending}
        onChange={(e) => {
          const next = new URLSearchParams(search.toString());
          next.set(param, e.target.value);
          start(() => router.push(`${pathname}?${next.toString()}`));
        }}
        className="h-10 rounded-lg border border-line-strong bg-surface px-3 font-medium focus:border-brand-600 focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Date input that navigates to ?date=YYYY-MM-DD. */
export function DateJump({ value, param = "date" }: { value: string; param?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  return (
    <input
      type="date"
      aria-label="Choose date"
      value={value}
      onChange={(e) => {
        if (!e.target.value) return;
        const next = new URLSearchParams(search.toString());
        next.set(param, e.target.value);
        router.push(`${pathname}?${next.toString()}`);
      }}
      className="h-10 rounded-lg border border-line-strong bg-surface px-3 font-medium focus:border-brand-600 focus:outline-none"
    />
  );
}
