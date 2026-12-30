"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, type ReactNode } from "react";
import { confirmTwoStep, startTwoStep } from "@/app/(tabs)/settings/security/actions";
import { ActionForm, Answer, Field, TextInput } from "@/components/form";
import { AppStoreLogo, GooglePlayLogo } from "@/components/store-logos";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import type { ActionState } from "@/lib/action-result";

function Copy({ text, label }: { text: string; label: string }) {
  const w = useT().security;
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn-big btn-sec" onClick={() => navigator.clipboard?.writeText(text).then(() => setDone(true), () => setDone(false))}>
      <span aria-live="polite">{done ? w.copied : label}</span>
    </button>
  );
}

/**
 * Two-step sign-in, one step at a time (owner, 30 Dec 2026): the code app, the password, the picture, the first
 * code, the spare codes. `on`: it is on; the codes just made are still shown until they are kept. They are never
 * stored in the browser and cannot be shown again. `children`: what stands here when nothing is being set up.
 */
export function TwoStepWizard({ on, after, children }: { on: boolean; after: string; children?: ReactNode }) {
  const t = useT();
  const w = t.security;
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [made, start, pending] = useActionState(startTwoStep, null);
  const [kept, setKept] = useState(false);
  const all = w.steps.length;
  const now = made?.codes && on ? 5 : step === 2 && made?.qr ? 3 : step;
  if (on && !made?.codes) return children;
  if (kept) return children;
  const bad = !!made && !made.result.ok;
  const confirm = async (was: ActionState, form: FormData) => confirmTwoStep(was, form);
  return (
    <section className="tk-card two-step" aria-labelledby="two-step-now">
      <ol className="two-step-dots" aria-hidden="true">
        {w.steps.map((s, i) => (
          <li key={s} data-on={i < now || undefined} />
        ))}
      </ol>
      <p className="note">{fmt(w.stepOf, { n: now, all })}</p>
      <h2 id="two-step-now">{w.steps[now - 1]}</h2>
      {now === 1 ? (
        <>
          <p>{w.appNote}</p>
          <div className="two">
            <a className="btn-big store-link" href="https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2" target="_blank" rel="noopener noreferrer">
              <GooglePlayLogo />
              <span>
                <small>Android</small>
                Google Play
              </span>
            </a>
            <a className="btn-big store-link" href="https://apps.apple.com/app/google-authenticator/id388497605" target="_blank" rel="noopener noreferrer">
              <AppStoreLogo />
              <span>
                <small>iPhone</small>
                App Store
              </span>
            </a>
          </div>
          <button type="button" className="btn-big btn-pri" onClick={() => setStep(2)}>
            {w.haveApp}
          </button>
        </>
      ) : null}
      {now === 2 ? (
        <form action={start} className="form" aria-busy={pending || undefined} noValidate>
          <p className="note">{w.passwordNote}</p>
          <Field label={w.password} htmlFor="password">
            <TextInput name="password" type="password" autoComplete="current-password" maxLength={128} aria-invalid={bad || undefined} required />
          </Field>
          <Answer state={bad ? made.result : null} />
          <button type="submit" className="btn-big btn-pri" disabled={pending}>
            {pending ? w.working : w.setUp}
          </button>
        </form>
      ) : null}
      {now === 3 && made?.qr ? (
        <div className="tg-link">
          <p>{w.scan}</p>
          {/* A picture made on the server for this one login. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={made.qr} width={220} height={220} alt={w.qr} />
          <p>{w.samePhone}</p>
          <a className="btn-big btn-sec" href={made.uri}>
            {w.openApp}
          </a>
          <p>{w.orType}</p>
          <code className="two-step-key">{made.secret}</code>
          <small className="note">{w.keyHow}</small>
          <Copy text={made.secret ?? ""} label={w.copy} />
          <button type="button" className="btn-big btn-pri" onClick={() => setStep(4)}>
            {w.added}
          </button>
        </div>
      ) : null}
      {now === 4 ? (
        <>
          <ActionForm action={confirm} submit={w.turnOn} working={w.working}>
            <Field label={w.code} htmlFor="code" hint={w.codeHint}>
              <TextInput name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required hint />
            </Field>
          </ActionForm>
          <button type="button" className="btn-big btn-sec" onClick={() => setStep(3)}>
            {t.common.back}
          </button>
        </>
      ) : null}
      {now === 5 ? (
        <>
          <p>{w.spare}</p>
          <ul className="two-step-codes" data-testid="spare-codes">
            {made?.codes?.map((c) => (
              <li key={c}>
                <code>{c}</code>
              </li>
            ))}
          </ul>
          <Copy text={made?.codes?.join("\n") ?? ""} label={w.copyCodes} />
          <button
            type="button"
            className="btn-big btn-pri"
            onClick={() => {
              setKept(true);
              router.push(after);
            }}
          >
            {w.kept}
          </button>
        </>
      ) : null}
    </section>
  );
}

/** What it is good for, in three lines. */
export function WhyTwoStep() {
  const w = useT().security;
  return (
    <section className="tk-card two-step-why">
      <h2>{w.whyTitle}</h2>
      <ul>
        {w.why.map((x) => (
          <li key={x}>
            <Icon name="check" /> {x}
          </li>
        ))}
      </ul>
    </section>
  );
}
