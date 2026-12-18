"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Badge } from "@/components/ui";
import type { FormState } from "@/lib/forms";

/**
 * "Test the link": whether a test message reached this chat (the person tapped “I got it” under it
 * in Telegram), and the button that sends one. Settings → Telegram (own chat) and a staff member's
 * page (the office). The page works out the state on the server; the server action checks who may send.
 */
export function TelegramTest({
  action,
  hidden,
  title,
  badge,
  tested,
  line,
  button,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  hidden?: Record<string, string>;
  title: string;
  badge: string;
  tested: boolean;
  line: string;
  button: string;
}) {
  return (
    <section aria-label={title} className="space-y-3 rounded-xl border border-line bg-canvas/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <Badge tone={tested ? "success" : "warning"}>{badge}</Badge>
      </div>
      <p className="text-sm text-muted">{line}</p>
      <ActionForm action={action}>
        {Object.entries(hidden ?? {}).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <SubmitButton variant={tested ? "secondary" : "primary"}>{button}</SubmitButton>
      </ActionForm>
    </section>
  );
}
