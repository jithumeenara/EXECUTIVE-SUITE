"use client";

import { IconTile } from "@/components/ui/icons";
import { useFormStatus } from "react-dom";
import { useT } from "@/i18n/client";
import { signOut } from "./actions";

function Button() {
  const { pending } = useFormStatus();
  const t = useT();
  return (
    <button type="submit" className="list-row row-button" disabled={pending} aria-busy={pending || undefined}>
      <IconTile name="signOut" tone="red" />
      <span>{t.settings.signOut}</span>
    </button>
  );
}

/** Locks on the first tap; the server signs this device out and opens the sign-in page. */
export function SignOutButton() {
  return (
    <form action={signOut}>
      <Button />
    </form>
  );
}
