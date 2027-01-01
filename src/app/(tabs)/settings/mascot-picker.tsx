"use client";

import { useRef, useState, useSyncExternalStore, useTransition } from "react";
import { voice } from "@/components/mascot/voice";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { saveMascot } from "./actions";

/**
 * The mascot on the dashboard, on or off for this login: marked only after the server has kept it. Below
 * it, while it is shown, its voice: for this device alone, and it says a word at once when switched on.
 */
export function MascotPicker({ on, sample, words }: { on: boolean; /** A recording to hear. */ sample: string | null; words: { set: string; on: string; off: string; sound: string; soundOn: string; soundOff: string; soundNote: string; soundLost: string } }) {
  const t = useT();
  const [busy, start] = useTransition();
  const [failed, setFailed] = useState<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  // Not known on the server: nothing is marked until the browser has said it.
  const aloud = useSyncExternalStore<boolean | null>(voice.subscribe, voice.on, () => null);
  const choose = (next: boolean) =>
    start(async () => {
      const ok = await saveMascot(next).catch(() => false);
      setFailed(ok ? null : t.refusals.failed);
    });
  const speak = (next: boolean) => {
    player.current?.pause();
    if (!voice.set(next)) return setFailed(words.soundLost);
    setFailed(null);
    if (!next || !sample) return;
    player.current = new Audio(sample);
    void player.current.play().catch(() => undefined);
  };
  return (
    <>
      <div className="theme-pick is-two" role="group" aria-label={words.set} aria-busy={busy}>
        {[true, false].map((k) => (
          <button key={String(k)} type="button" className="press" aria-pressed={on === k} disabled={busy} onClick={() => k !== on && choose(k)}>
            <Icon name={k ? "eye" : "eyeOff"} />
            {k ? words.on : words.off}
          </button>
        ))}
      </div>
      {on ? (
        <div className="mascot-sound">
          <p className="mascot-sound-title">{words.sound}</p>
          <div className="theme-pick is-two" role="group" aria-label={words.sound}>
            {[true, false].map((k) => (
              <button key={String(k)} type="button" className="press" aria-pressed={aloud === k} onClick={() => k !== aloud && speak(k)}>
                <Icon name={k ? "sound" : "soundOff"} />
                {k ? words.soundOn : words.soundOff}
              </button>
            ))}
          </div>
          <p className="note">{words.soundNote}</p>
        </div>
      ) : null}
      {failed ? (
        <p className="form-answer is-error" role="alert">
          {failed}
        </p>
      ) : null}
    </>
  );
}
