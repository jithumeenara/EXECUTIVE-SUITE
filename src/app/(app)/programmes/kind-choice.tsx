"use client";

import { useState } from "react";
import { PROGRAMME_KINDS, guessKind, type ProgrammeKind } from "@/lib/programme-kind";
import { useT } from "@/i18n/client";

/**
 * Official, wedding, birthday or another function. Until the person picks one, the title makes the
 * guess (`guess(title)`); after a pick the title no longer changes it.
 */
export function useKind(initial: ProgrammeKind, autoGuess: boolean) {
  const [kind, setKind] = useState<ProgrammeKind>(initial);
  const [picked, setPicked] = useState(!autoGuess);
  return {
    kind,
    guess: (title: string) => {
      if (!picked) setKind(guessKind(title));
    },
    pick: (k: ProgrammeKind) => {
      setPicked(true);
      setKind(k);
    },
  };
}

export function KindChoice({ value, onPick }: { value: ProgrammeKind; onPick: (k: ProgrammeKind) => void }) {
  const f = useT().programmeForm;
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold text-ink-soft">{f.kind}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PROGRAMME_KINDS.map((k) => (
          <label
            key={k}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-line-strong px-1 text-center text-sm font-semibold transition-[background-color,border-color,color] duration-150 ease-out has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:text-brand-700 has-focus-visible:ring-2 has-focus-visible:ring-brand-100 pointer-coarse:min-h-[44px]"
          >
            <input type="radio" name="kind" value={k} checked={value === k} onChange={() => onPick(k)} className="sr-only" />
            {f.kinds[k]}
          </label>
        ))}
      </div>
      {value !== "OFFICIAL" && <p className="mt-1.5 text-sm text-muted">{f.kindHint}</p>}
    </fieldset>
  );
}
