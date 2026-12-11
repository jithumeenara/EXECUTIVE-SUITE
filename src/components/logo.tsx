export function Logo({ compact = false, subtitle = "Office Management" }: { compact?: boolean; subtitle?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-9 shrink-0" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill="#C8102E" />
        <path d="M9 10.5h14M9 16h10M9 21.5h14" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[15px] font-bold tracking-tight">Executive Suite</div>
          <div className="max-w-44 truncate text-xs text-muted">{subtitle}</div>
        </div>
      )}
    </div>
  );
}
