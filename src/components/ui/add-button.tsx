import Link from "next/link";
import { Icon } from "./icons";

/** The round red add button above the bottom bar; on a wide screen a labelled button at the top right. Its words: പ്രോഗ്രാം ചേർക്കുക. */
export function AddButton({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="fab" aria-label={label}>
      <Icon name="add" />
      <span className="fab-text" aria-hidden="true">
        {label}
      </span>
    </Link>
  );
}
