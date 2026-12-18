import Link from "next/link";
import { isBusyId } from "@/lib/programme-privacy";

/**
 * A link to a programme's page. A "Busy" row (a private programme the person may not see) has no
 * page for them, so it is shown as plain text.
 */
export function ProgrammeLink({ id, className, children, suffix = "" }: { id: string; className?: string; children: React.ReactNode; suffix?: string }) {
  if (isBusyId(id)) return <span className={className?.replace(/\bhover:underline\b/g, "")}>{children}</span>;
  return (
    <Link href={`/programmes/${id}${suffix}`} className={className}>
      {children}
    </Link>
  );
}
