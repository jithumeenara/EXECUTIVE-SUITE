"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { DialogButton } from "@/components/dialog";
import { useT } from "@/i18n/client";
import { PRIVACY, type Privacy } from "@/lib/programme-privacy";
import { saveProgrammePrivacy } from "../privacy-actions";

export interface PrivacyEditorProps {
  id: string;
  privacy: Privacy;
  /** People given it now (person keys). */
  keys: string[];
  /** What was stored when the page was made (privacyWas). */
  was: string;
  /** This executive's PAs and the staff. */
  options: { key: string; name: string; what: string }[];
}

/** The Admins choose who sees a programme: everyone, "Busy" for the others, or hidden; and who sees it all the same. */
export function PrivacyEditor(props: PrivacyEditorProps) {
  const t = useT().programme.privacy;
  // A new form each time it is opened, from what is stored then.
  const [opened, setOpened] = useState(0);
  return (
    <DialogButton label={t.change} ariaLabel={`${t.title}: ${t.change}`} title={t.title} variant="secondary" size="sm" className="shrink-0" onOpen={() => setOpened((n) => n + 1)}>
      {opened > 0 && <PrivacyForm key={opened} {...props} />}
    </DialogButton>
  );
}

const CHOICE: Record<Privacy, { label: "open" | "busyChoice" | "hidden"; hint: "openHint" | "busyHint" | "hiddenHint" }> = {
  OPEN: { label: "open", hint: "openHint" },
  BUSY: { label: "busyChoice", hint: "busyHint" },
  HIDDEN: { label: "hidden", hint: "hiddenHint" },
};

function PrivacyForm(props: PrivacyEditorProps) {
  const [{ id, keys, was, options }] = useState(props);
  const t = useT().programme.privacy;
  const [level, setLevel] = useState<Privacy>(props.privacy);
  const [on, setOn] = useState(() => new Set(keys));
  const flip = (key: string) =>
    setOn((s) => {
      const next = new Set(s);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return (
    <ActionForm action={saveProgrammePrivacy} closeOnSuccess>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="was" value={was} />
      <fieldset>
        <legend className="sr-only">{t.title}</legend>
        <div className="grid gap-2">
          {PRIVACY.map((k) => (
            <label
              key={k}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line-strong px-3 py-2 transition-[background-color,border-color] duration-150 ease-out has-checked:border-brand-600 has-checked:bg-brand-50 has-focus-visible:ring-2 has-focus-visible:ring-brand-100"
            >
              <input type="radio" name="privacy" value={k} checked={level === k} onChange={() => setLevel(k)} className="size-5 shrink-0 accent-fill" />
              <span className="min-w-0">
                <span className="block font-semibold leading-snug">{t[CHOICE[k].label]}</span>
                <span className="block text-sm text-muted">{t[CHOICE[k].hint]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {level !== "OPEN" && (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-semibold text-ink-soft">{t.people}</legend>
          <p className="text-sm text-muted">{t.peopleHint}</p>
          {options.length === 0 ? (
            <p className="rounded-xl bg-canvas px-3 py-2.5 text-sm text-ink-soft">{t.nobody}</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {options.map((o) => (
                <li key={o.key} className="px-3">
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 py-1.5">
                    <input type="checkbox" name="person" value={o.key} checked={on.has(o.key)} onChange={() => flip(o.key)} className="size-5 shrink-0 accent-fill" />
                    <span className="min-w-0">
                      <span className="block break-words font-semibold leading-snug">{o.name}</span>
                      {o.what && <span className="block text-xs text-muted">{o.what}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
      )}
      <SubmitButton className="h-12 w-full text-base">{t.save}</SubmitButton>
    </ActionForm>
  );
}

/** On a new programme (Admins only): who sees it from the start, so no alert about it goes to the others. People are chosen afterwards on its page. */
export function PrivacyChoice() {
  const t = useT().programme.privacy;
  const [level, setLevel] = useState<Privacy>("OPEN");
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold text-ink-soft">{t.title}</legend>
      <div className="grid grid-cols-3 gap-2">
        {PRIVACY.map((k) => (
          <label
            key={k}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-line-strong px-1 text-center text-sm font-semibold leading-tight transition-[background-color,border-color,color] duration-150 ease-out has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:text-brand-700 has-focus-visible:ring-2 has-focus-visible:ring-brand-100 pointer-coarse:min-h-[44px]"
          >
            <input type="radio" name="privacy" value={k} checked={level === k} onChange={() => setLevel(k)} className="sr-only" />
            {t[CHOICE[k].label]}
          </label>
        ))}
      </div>
      <p className="mt-1.5 text-sm text-muted">{t[CHOICE[level].hint]}</p>
    </fieldset>
  );
}
