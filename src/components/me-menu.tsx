"use client";

import { useState } from "react";
import { SignOutButton } from "@/app/(tabs)/settings/sign-out-button";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { initials } from "@/lib/initials";

/** One's own photo, or the first letters of the name. */
function Face({ name, photo, className }: { name: string; photo: string | null; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- served by our own signed-in route, not optimised
  return photo ? <img className={className} src={photo} alt="" /> : <span className={className}>{initials(name)}</span>;
}

/** The person signed in, at the far right of every page: a tap opens the two profiles and sign out. The member has one profile only. */
export function MeMenu({ name, photo, member }: { name: string; photo: string | null; member: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button type="button" className="me-btn press" aria-label={fmt(t.me.open, { name })} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Face name={name} photo={photo} className="me-face" />
      </button>
      <Sheet open={open} onClose={close} label={name}>
        {open ? (
          <div className="me-sheet" onClick={(e) => (e.target as HTMLElement).closest("a") && close()}>
            <Face name={name} photo={photo} className="me-face is-big" />
            <h2>{name}</h2>
            <ListBox spaced>
              <ListRow href="/profile" icon="official" tone="blue" title={member ? t.more.profile : t.me.executive} />
              {member ? null : <ListRow href="/profile/me" icon="profile" tone="violet" title={t.me.mine} />}
              <SignOutButton />
            </ListBox>
          </div>
        ) : null}
      </Sheet>
    </>
  );
}
