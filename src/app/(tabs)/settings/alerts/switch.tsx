"use client";

import { QuickForm } from "@/components/form";
import type { AlertKey, Audience } from "@/lib/alerts";
import { setRecipient } from "./actions";

export function RecipientSwitch({ alert, who, on, label }: { alert: AlertKey; who: Audience; on: boolean; label: string }) {
  return (
    <QuickForm action={setRecipient} values={{ alert, who, on: on ? "0" : "1", was: on ? "1" : "0" }} className="pick" pressed={on}>
      {label}
    </QuickForm>
  );
}
