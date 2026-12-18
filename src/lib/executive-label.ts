// How a person whose schedule this is (an "executive" inside the app) is named in messages:
// their name and designation ("Jithu L R, MLA"), never the word "executive". Pure.

export function executiveLabel(e: { name: string; designation?: string | null }): string {
  const name = e.name.trim();
  const designation = e.designation?.trim() ?? "";
  if (!designation) return name;
  // Already in the name ("Jithu MLA"): not twice.
  if (name.toLowerCase().includes(designation.toLowerCase())) return name;
  return `${name}, ${designation}`;
}

/** Prisma select for executiveLabel. */
export const EXECUTIVE_LABEL = { name: true, designation: true } as const;
