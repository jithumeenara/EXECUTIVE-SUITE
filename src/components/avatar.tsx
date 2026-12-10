import { cn } from "@/components/ui";

/** "Anu (PA)" → "AP"; works for Malayalam and other scripts too. */
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.match(/\p{L}/u)?.[0]?.toUpperCase() ?? "")
    .join("");
}

const SIZES = { sm: "size-8 text-xs", md: "size-10 text-sm", lg: "size-20 text-xl" } as const;
const PIXELS = { sm: 32, md: 40, lg: 80 } as const;

/**
 * A person's photo, or their initials when there is none. The name is shown next to it,
 * so the picture is decorative (empty alt). Photos come from /api/users/[id]/photo, which checks access.
 */
export function Avatar({ userId, name, photoVersion, size = "md", className }: { userId: string; name: string; photoVersion?: number | null; size?: keyof typeof SIZES; className?: string }) {
  const box = cn("shrink-0 rounded-full", SIZES[size], className);
  if (photoVersion) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- private, access-checked image; the optimiser would cache it publicly
      <img src={`/api/users/${encodeURIComponent(userId)}/photo?v=${photoVersion}`} alt="" width={PIXELS[size]} height={PIXELS[size]} className={cn(box, "bg-canvas object-cover")} />
    );
  }
  return (
    <span aria-hidden="true" className={cn(box, "grid place-items-center bg-canvas font-bold text-ink-soft")}>
      {initials(name)}
    </span>
  );
}
