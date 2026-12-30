"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import { LinkForm } from "./link-form";

/** The link icon on "Add programme": the organiser fills it in instead (owner, 30 Dec 2026). */
export function LinkSheet({ member, kinds }: { member: string | null; kinds: string[] }) {
  const w = useT().organiser;
  const [id, setId] = useState<string | null>(null);
  const fresh = () => setId(crypto.randomUUID());
  return (
    <>
      <button type="button" className="icon-btn press" aria-haspopup="dialog" aria-label={w.instead} title={w.instead} onClick={fresh}>
        <Icon name="link" />
      </button>
      <Sheet open={id !== null} onClose={() => setId(null)} label={w.instead}>
        {id ? (
          <>
            <h2 className="sheet-title">{w.instead}</h2>
            <p className="note">{w.insteadLead}</p>
            <LinkForm key={id} id={id} member={member} kinds={kinds} onAgain={fresh} />
          </>
        ) : null}
      </Sheet>
    </>
  );
}
