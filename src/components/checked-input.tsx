"use client";

import { useState, type InputHTMLAttributes } from "react";
import { useInvalid } from "@/components/form";
import { useT } from "@/i18n/client";
import { cleanUsername, mailProblem } from "@/lib/login-name";
import { phoneProblem } from "@/lib/people";

const CHECKS = {
  phone: (v: string) => (v.trim() ? phoneProblem(v.trim()) : null),
  mail: (v: string) => (v.trim() ? mailProblem(cleanUsername(v)) : null),
};

/**
 * A phone number or a mail ID that says what is wrong as soon as the field is left, before anything is sent. The
 * server checks it again. `was`: what is stored already; a number from before is left in peace.
 */
export function CheckedInput({ name, check, was, hint, ...rest }: InputHTMLAttributes<HTMLInputElement> & { name: string; check: keyof typeof CHECKS; was?: string; hint?: boolean }) {
  const t = useT();
  const refused = useInvalid(name);
  const [bad, setBad] = useState<"badPhone" | "badMail" | "mailSlip" | null>(null);
  const look = (v: string) => setBad(was !== undefined && v.trim() === was ? null : CHECKS[check](v));
  return (
    <>
      <input
        id={name}
        name={name}
        className="input"
        aria-invalid={!!bad || refused || undefined}
        aria-describedby={[bad ? `${name}-bad` : "", hint ? `${name}-hint` : ""].filter(Boolean).join(" ") || undefined}
        {...rest}
        onBlur={(e) => look(e.currentTarget.value)}
        onChange={(e) => {
          // While it is wrong, the words go away with the key that puts it right.
          if (bad) look(e.currentTarget.value);
        }}
      />
      {bad ? (
        <small className="field-bad" id={`${name}-bad`} role="alert">
          {t.refusals[bad]}
        </small>
      ) : null}
    </>
  );
}
